/** @jest-environment node */
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Session } from 'next-auth';

import { getAdjacentReferralIds, getReferrals } from '@/lib/server/referrals';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { NPSToken } from '@/models/nps-token';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));

const session = { user: { role: 'admin' } } as Session;
const agentUserId = new Types.ObjectId();
const agent = { _id: new Types.ObjectId(), name: 'Agent', email: 'agent@example.org', ahaDesignation: 'AHA' };
const mc = { _id: new Types.ObjectId(), name: 'MC', email: 'mc@example.org' };
const now = new Date();
const referrals = Array.from({ length: 28 }, (_, i) => ({
  _id: new Types.ObjectId(), assignedAgent: agent._id, lender: mc._id, origin: 'admin',
  status: 'Closed', clientType: 'Buyer', borrower: { name: 'Client ' + i, email: 'client@example.org' },
  createdAt: new Date(now.getTime() + i * 1000),
}));
const payments = referrals.map(({ _id }) => ({
  _id: new Types.ObjectId(), referralId: _id, usedAssignedAgent: true, usedAfc: true, side: 'buy',
  status: 'paid', agentId: agent._id, createdAt: now,
}));
const seller = { ...payments[0], _id: new Types.ObjectId(), side: 'sell', usedAfc: false };
function invite(index: number, role: string, submitted: boolean) {
  const { referralId, _id: paymentId } = payments[index];
  const inviteKey = [referralId, paymentId, role].join(':');
  return {
    type: 'survey', referralId, paymentId, inviteKey, token: inviteKey,
    createdAt: now, sentAt: now, submitted, expiresAt: new Date(now.getTime() + 60_000),
  };
}
let database: MongoMemoryServer;

beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  const agitId = new Types.ObjectId();
  await Agent.collection.insertMany([
    { ...agent, userId: agentUserId },
    { ...agent, _id: agitId, email: 'agit@example.org', ahaDesignation: 'AGIT' },
  ]);
  await LenderMC.collection.insertOne(mc);
  await Referral.collection.insertMany([
    { ...referrals[0], clientType: 'Both', surveySkips: [{ dealId: String(seller._id), skippedAt: now }] },
    { ...referrals[1], status: 'Lost' },
    ...referrals.slice(2, 24),
    { ...referrals[24], origin: 'agent' },
    { ...referrals[25], assignedAgent: agitId },
    { ...referrals[26], status: 'Lost', timeline: 'asap' },
    { ...referrals[27], deletedAt: now },
  ]);
  await Payment.collection.insertMany([
    payments[0], seller, { ...payments[1], status: 'terminated' },
    ...payments.slice(2, 26), payments[27],
  ]);
  await NPSToken.collection.insertMany([
    invite(0, 'client', false),
    ...['agent', 'mc', 'client'].map((role) => invite(1, role, role === 'agent')),
    ...['agent', 'mc', 'client'].map((role) => invite(2, role, true)),
    { ...invite(3, 'client', false), sentAt: null },
  ]);
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

it('sorts by receipt before paging and keeps filtered navigation and explicit sorts consistent', async () => {
  const imported = referrals[23];
  const older = new Date(now.getTime() - 86_400_000);
  const future = new Date(now.getTime() + 86_400_000);
  const context = { session, surveyStatus: 'eligible', pageSize: 20 };
  await Referral.collection.updateOne({ _id: imported._id }, { $set: { referralDate: older } });
  await Referral.collection.updateOne({ _id: referrals[0]._id }, { $set: { referralDate: future } });
  try {
    const list = await getReferrals({ ...context, page: 2 });
    expect(list.items.slice(-2).map(item => item._id)).toEqual([String(referrals[0]._id), String(imported._id)]);
    expect(list.items.at(-1)).toMatchObject({
      createdAt: imported.createdAt.toISOString(), referredAt: older.toISOString(),
    });
    expect(list.items.at(-2)?.referredAt).toBe(now.toISOString());
    expect(await getAdjacentReferralIds(String(imported._id), context)).toEqual({
      prevId: String(referrals[0]._id), nextId: null,
    });
    const ascending = await getReferrals({ ...context, sortBy: 'referredAt', sortDirection: 'asc' });
    expect(ascending.items[0]._id).toBe(String(imported._id));
    const byName = await getReferrals({ ...context, sortBy: 'borrowerName', sortDirection: 'asc' });
    expect(byName.items[0]._id).toBe(String(referrals[0]._id));
  } finally {
    await Referral.collection.updateMany(
      { _id: { $in: [imported._id, referrals[0]._id] } }, { $unset: { referralDate: '' } }
    );
  }
});

it('measures invitations per eligible transaction across pages, listing each referral once', async () => {
  const result = await getReferrals({ session, surveyStatus: 'eligible', page: 2, pageSize: 20 });
  expect(result.total).toBe(25);
  expect(result.items).toHaveLength(5);
  expect(result.surveyCoverage).toEqual({
    eligible: 26, sent: 3, partial: 1, awaiting: 1, completed: 1, unsent: 22, skipped: 1,
  });
});

it.each([
  ['skipped', 0], ['partial', 0], ['awaiting', 1], ['completed', 2],
] as const)('filters %s transactions without losing the full denominator', async (surveyStatus, index) => {
  const result = await getReferrals({ session, surveyStatus });
  expect(result.surveyCoverage?.eligible).toBe(26);
  expect(result.items.map((item) => item._id)).toEqual([String(referrals[index]._id)]);
});

it('combines other filters with survey eligibility and follows matching referrals for navigation', async () => {
  const onlyLost = await getReferrals({ session, surveyStatus: 'unsent', timeline: 'asap' });
  expect(onlyLost.items.map((item) => item._id)).toEqual([String(referrals[26]._id)]);
  expect(onlyLost.surveyCoverage).toMatchObject({ eligible: 1, sent: 0, unsent: 1 });
  const context = { session, surveyStatus: 'unsent', status: 'Closed' };
  const first = await getReferrals(context);
  expect(first.total).toBe(21);
  expect(first.surveyCoverage).toMatchObject({ eligible: 24, sent: 2 });
  expect(await getAdjacentReferralIds(String(referrals[3]._id), context)).toEqual({
    prevId: String(referrals[4]._id), nextId: null,
  });
});

it('never looks up survey history for non-admin requests, invalid status or unfiltered referrals', async () => {
  const find = jest.spyOn(NPSToken, 'find');
  try {
    for (const params of [
      { session },
      { session, surveyStatus: 'bad-filter' },
      { session: { user: { role: 'manager' } } as Session, surveyStatus: 'unsent' },
    ]) {
      const list = await getReferrals(params);
      expect(list.surveyCoverage).toBeUndefined();
      expect(list.total).toBe(27);
    }
    expect(find).not.toHaveBeenCalled();
  } finally {
    find.mockRestore();
  }
});

it('prefills closing details only from the newest deal assigned to the signed-in agent on their side', async () => {
  const referralId = new Types.ObjectId();
  const anotherAgent = new Types.ObjectId();
  const agentSession = { user: { role: 'agent', id: String(agentUserId) } } as Session;
  await Referral.collection.insertOne({
    ...referrals[0], _id: referralId, clientType: 'Both', buySideAgent: agent._id, sellSideAgent: anotherAgent,
  });
  try {
    const payment = (day: number) => ({
      ...payments[0], _id: new Types.ObjectId(), referralId, status: 'under_contract',
      closingDate: new Date(Date.UTC(2026, 11, day)), createdAt: new Date(Date.UTC(2026, 10, day)),
    });
    await Payment.collection.insertMany([
      payment(1),
      { ...payment(2), usedAfc: false },
      { ...payment(3), side: 'sell' },
      { ...payment(4), agentId: anotherAgent },
      { ...payment(5), usedAssignedAgent: false },
      { ...payment(6), agentAttribution: 'OUTSIDE_AGENT' },
    ]);
    const rows = await getReferrals({ session: agentSession, fetchAll: true });
    const row = rows.items.find((item) => item._id === String(referralId));
    expect(row?.closingDeal).toEqual({ closingDate: '2026-12-02T00:00:00.000Z', usedAfc: false });
  } finally {
    await Payment.collection.deleteMany({ referralId });
    await Referral.collection.deleteOne({ _id: referralId });
  }
});
