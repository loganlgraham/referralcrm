import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, jest } from '@jest/globals';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { NextRequest } from 'next/server';

import { POST as reviewDuplicate } from '@/app/api/admin/inbound-duplicates/[id]/route';
import { POST as receive } from '@/app/api/inbound-email/route';
import { GET as openLink, POST as confirmChange } from '@/app/api/request-agent-change/route';
import { sendTransactionalEmail } from '@/lib/email';
import { generateAndReconcileAdminTasks } from '@/lib/server/admin-task-reconciler';
import { requestAgentChange } from '@/lib/server/inbound-duplicates';
import { getNotifications, markNotificationsAsRead } from '@/lib/server/notifications';
import { Agent } from '@/models/agent';
import { InboundDuplicateReview } from '@/models/inbound-duplicate-review';
import { LenderMC } from '@/models/lender';
import { Notification } from '@/models/notification';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

// Only connect to the disposable local replica. Exercise real indexes and concurrent requests.
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/auth', () => ({ getCurrentSession: async () => ({ user: mockUser }) }));
jest.mock('@/lib/email', () => ({ sendTransactionalEmail: jest.fn(async () => true) }));
jest.mock('@/lib/server/gcs', () => ({ uploadEmailAttachment: jest.fn() }));
jest.mock('@/lib/server/inbound-email-ai-parser', () => ({ extractInboundEmailFieldsWithAI: async () => null }));
jest.mock('@/lib/server/referral-notes-cleanup', () => ({ cleanReferralNotes: async (text: string) => text }));
jest.mock('@/lib/server/admin-task-reconciler', () => ({ generateAndReconcileAdminTasks: jest.fn(async () => {}) }));
jest.mock('@/lib/server/agent-auto-suggest', () => ({ canPersistAutoAgentAssignment: () => false }));
jest.mock('@/lib/server/mock-fub-send', () => ({ sendNewOosIntakeToFub: jest.fn(async () => {}) }));
jest.mock('@/lib/server/live-fub-handoff', () => ({ liveFubEnabled: () => false }));
jest.setTimeout(60_000);

const mockUser = { id: String(new Types.ObjectId()), email: 'admin@example.test', role: 'admin', name: 'Admin' };
const mc = { name: 'Maya Frost', email: 'maya@example.test' };
const agent = { name: 'Sam Smith', phone: '303-555-0101', email: 'sam@example.test', brokerage: 'Test Homes' };
const originalId = new Types.ObjectId();
const oldNumber = '10000000001';
const newNumber = '20000000002';
const mail = jest.mocked(sendTransactionalEmail);
const originalEnv = process.env;
const originalFetch = global.fetch;
const messages = new Map<string, string>();
const secret = 'local-test-signature';
let mongo: MongoMemoryReplSet;
let agentId: Types.ObjectId;

beforeAll(async () => {
  process.env = {
    ...originalEnv,
    RESEND_INBOUND_SECRET: secret,
    RESEND_API_KEY: 'test-only',
    VERCEL_ENV: 'test',
    NEXTAUTH_SECRET: 'local-test-only',
    REFERRAL_NOTIFICATION_RECIPIENTS: mockUser.email,
  };
  global.fetch = async (url) => {
    const id = String(url).split('/').pop()!;
    const text = messages.get(id);
    if (!text) throw new Error('Unexpected external request');
    return Response.json({ id, text, to: ['import+aha@referrio.app'], from: 'forwarder@example.test' });
  };
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri('inbound-duplicates-test'));
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await User.create({ ...mockUser, _id: mockUser.id, username: 'admin', passwordHash: 'unused' });
  await LenderMC.create(mc);
  agentId = (await Agent.create(agent))._id;
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockUser.role = 'admin';
  messages.clear();
  await Promise.all([Referral.deleteMany({}), InboundDuplicateReview.deleteMany({}), Notification.deleteMany({})]);
  await Referral.create({
    _id: originalId, borrower: { name: 'Taylor Reed', email: 'Taylor+Home@Example.test', phone: '303-555-0100' },
    status: 'Paired', assignedAgent: agentId, loanFileNumber: oldNumber, lookingInZip: '80202', clientType: 'Buyer',
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  global.fetch = originalFetch;
  process.env = originalEnv;
});

function deliver(id: string, loan = newNumber, email = '  taylor+HOME@example.test  ') {
  messages.set(id, [
    'Full Name: Taylor Reed', `Email: ${email}`, 'Phone: 720-555-0102', 'ZIP: 80203', 'Source: MayaF',
    `Loan Number: ${loan}`, 'Notes: New search details',
  ].join('\n'));
  const body = JSON.stringify({ type: 'email.received', data: { email_id: id } });
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  return receive(new NextRequest('https://referrio.app/api/inbound-email', {
    method: 'POST', body, headers: { 'resend-signature': signature },
  }));
}

function decide(id: string, decision: 'accept' | 'reject') {
  const request = new NextRequest(`https://referrio.app/api/admin/inbound-duplicates/${id}`, {
    method: 'POST', body: JSON.stringify({ decision }), headers: { 'Content-Type': 'application/json' },
  });
  return reviewDuplicate(request, { params: { id } });
}

async function pendingReview(messageId: string, loan = newNumber) {
  expect((await deliver(messageId, loan)).status).toBe(202);
  const review = await InboundDuplicateReview.findOne({ existingReferralId: originalId, status: 'pending' }).orFail();
  return String(review._id);
}

it('holds a matched address outside transfers and never replays a loan change or email', async () => {
  const id = await pendingReview('one');
  expect((await deliver('one')).status).toBe(202);
  expect(await Referral.countDocuments()).toBe(1);
  expect(await Notification.countDocuments()).toBe(1);
  expect(await Notification.exists({
    type: 'duplicate_referral', userId: mockUser.id, referralId: originalId, duplicateReviewId: id,
  })).toBeTruthy();
  const original = await Referral.findById(originalId).orFail();
  expect(original.loanFileNumber).toBe(newNumber);
  expect(original.notes).toHaveLength(1);
  expect(original.notes[0]).toMatchObject({
    authorRole: 'system', content: expect.stringContaining(oldNumber), emailedTargets: [],
  });
  expect(original.borrower.phone).toBe('303-555-0100');
  expect(original.status).toBe('Paired');
  expect(generateAndReconcileAdminTasks).not.toHaveBeenCalled();
  expect(mail).toHaveBeenCalledTimes(1);
  const [reply] = mail.mock.calls[0];
  expect(reply.to).toEqual([mc.email]);
  for (const detail of [...Object.values(agent), 'LOS', 'https://referrio.app/api/request-agent-change']) {
    expect(reply.text).toContain(detail);
  }
  expect(reply.text).not.toContain(oldNumber);
  expect((await deliver('two', '30000000003')).status).toBe(202);
  expect((await deliver('one')).status).toBe(202);
  expect(await InboundDuplicateReview.countDocuments()).toBe(2);
  expect((await Referral.findById(originalId)).loanFileNumber).toBe('30000000003');
  expect(mail).toHaveBeenCalledTimes(2);
});

it('serializes simultaneous first imports with the same email but different message IDs', async () => {
  const results = await Promise.all([
    deliver('first', '40000000004', 'new@example.test'),
    deliver('second', '50000000005', 'NEW@example.test'),
  ]);
  expect(results.map((res) => res.status).sort()).toEqual([200, 202]);
  expect(await Referral.countDocuments({ 'borrower.email': 'new@example.test' })).toBe(1);
  expect(await InboundDuplicateReview.countDocuments({ status: 'pending' })).toBe(1);
  expect(generateAndReconcileAdminTasks).toHaveBeenCalledTimes(1);
});

it('keeps a conflicting number on its own file and a pending review available after marking all read', async () => {
  await Referral.create({
    borrower: { name: 'Other Borrower', email: 'other@example.test', phone: '303-555-0112' },
    loanFileNumber: newNumber, lookingInZip: '80202', clientType: 'Buyer',
  });
  const id = await pendingReview('conflict');
  expect((await InboundDuplicateReview.findById(id))?.loanConflict).toBe(true);
  expect((await Referral.findById(originalId)).loanFileNumber).toBe(oldNumber);
  await markNotificationsAsRead(mockUser.id);
  await Notification.create({
    userId: mockUser.id, type: 'note', referralId: originalId, borrowerName: 'Taylor Reed',
    actorRole: 'admin', actorName: 'Admin', content: 'A newer notification', createdAt: new Date(Date.now() + 1_000),
  });
  expect(await getNotifications(mockUser.id, 1)).toEqual(expect.arrayContaining([
    expect.objectContaining({ duplicateReviewId: id, duplicateStatus: 'pending' }),
  ]));
});

it('allows only admins to accept and creates a single transfer for simultaneous decisions', async () => {
  const id = await pendingReview('accept');
  mockUser.role = 'mc';
  expect((await decide(id, 'accept')).status).toBe(403);
  mockUser.role = 'admin';
  const results = await Promise.all([decide(id, 'accept'), decide(id, 'accept')]);
  expect(results.some((res) => res.ok)).toBe(true);
  expect(results.every((res) => res.ok || res.status === 409)).toBe(true);
  expect((await InboundDuplicateReview.findById(id))?.status).toBe('accepted');
  expect(await Referral.countDocuments()).toBe(2);
  const accepted = await Referral.findOne({ 'inboundEmail.messageId': 'accept' }).orFail();
  expect(accepted.borrower.email).toBe('taylor+home@example.test');
  expect(accepted.loanFileNumber).toBeUndefined();
  expect(accepted.notes).toEqual(expect.arrayContaining([expect.objectContaining({ content: expect.stringContaining(newNumber) })]));
  expect((await Referral.findById(originalId)).loanFileNumber).toBe(newNumber);
  expect((await deliver('accept')).status).toBe(202);
  expect(generateAndReconcileAdminTasks).toHaveBeenCalledTimes(1);
});

it('leaves a rejected referral intact and allows a subsequent MC request', async () => {
  const id = await pendingReview('reject', oldNumber);
  expect((await decide(id, 'reject')).status).toBe(200);
  expect((await InboundDuplicateReview.findById(id))?.status).toBe('rejected');
  expect((await decide(id, 'accept')).ok).toBe(false);
  expect(await requestAgentChange(id)).toBe('requested');
  expect(await requestAgentChange(id)).toBe('already_requested');
  expect(mail).toHaveBeenCalledTimes(2);
  expect(await Referral.countDocuments()).toBe(1);
  expect((await Referral.findById(originalId)).notes).toHaveLength(0);
});

it('treats an MC confirmation as a single admin alert and closes the pending transfer', async () => {
  const id = await pendingReview('reassign');
  const link = mail.mock.calls[0][0].text.match(/https:\/\/referrio\.app\/api\/request-agent-change\?\S+/)![0];
  const token = new URL(link).searchParams.get('token')!;
  expect((await openLink(new NextRequest(link))).ok).toBe(true);
  expect(mail).toHaveBeenCalledTimes(1);
  const confirm = () => confirmChange(new NextRequest(link.split('?')[0], {
    method: 'POST', body: new URLSearchParams({ token, confirm: 'yes' }),
  }));
  await Promise.all([confirm(), confirm()]);
  expect((await InboundDuplicateReview.findById(id))?.status).toBe('reassignment_requested');
  expect((await decide(id, 'accept')).ok).toBe(false);
  expect(mail).toHaveBeenCalledTimes(2);
  expect(mail.mock.calls[1][0].to).toEqual([mockUser.email]);
  expect(mail.mock.calls[1][0].text).toContain(`https://referrio.app/referrals/${originalId}`);
  expect(await Notification.countDocuments({
    type: 'agent_reassignment_requested', userId: mockUser.id, referralId: originalId,
  })).toBe(1);
  expect(await Referral.countDocuments()).toBe(1);
  expect(String((await Referral.findById(originalId)).assignedAgent)).toBe(String(agentId));
  expect(generateAndReconcileAdminTasks).not.toHaveBeenCalled();
});
