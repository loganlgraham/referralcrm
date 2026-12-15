/** @jest-environment node */
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { NextRequest } from 'next/server';

import { GET as getAdminNotifications } from '@/app/api/admin/notifications/route';
import { POST as addDeal } from '@/app/api/payments/route';
import { POST as setStatus } from '@/app/api/referrals/[id]/status/route';
import { Agent } from '@/models/agent';
import { Notification } from '@/models/notification';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/auth', () => ({ getCurrentSession: async () => ({ user: mockActor }) }));
jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));
jest.mock('@/lib/server/mock-fub-send', () => ({ sendOnPair: jest.fn() }));
jest.mock('@/lib/server/closing-task-reconciler', () => ({ reconcileClosingAdminTasks: async () => {} }));
jest.mock('@/lib/server/admin-task-reconciler', () => ({ generateAndReconcileAdminTasks: async () => {} }));
jest.setTimeout(60_000);

const agent = { id: String(new Types.ObjectId()), role: 'agent', name: 'Alex Agent' };
const admin = { id: String(new Types.ObjectId()), role: 'admin', name: 'Avery Admin' };
let mockActor = agent;
let mongo: MongoMemoryServer;
const agentId = new Types.ObjectId();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.create({ _id: admin.id, role: 'admin', username: 'admin', email: 'admin@example.test', passwordHash: 'unused' });
  await Agent.create({ _id: agentId, userId: agent.id, name: agent.name, email: 'agent@example.test' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function makeReferral(fields: object = {}) {
  const referral = await Referral.create({
    clientType: 'Buyer', status: 'Active Lead', buyStatus: 'Active Lead',
    assignedAgent: agentId, buySideAgent: agentId, loanFileNumber: '10000000001', lookingInZip: '80202',
    borrower: { name: 'Jamie Buyer', email: 'jamie@example.test', phone: '303-555-0100' },
    ...fields,
  });
  return String(referral._id);
}

function post(path: string, body: object) {
  return new NextRequest(`http://localhost/api/${path}`, { method: 'POST', body: JSON.stringify(body) });
}

it.each([agent, admin])('alerts admins once when an $role saves the deal before submitting the status', async (actor) => {
  mockActor = actor;
  const referralId = await makeReferral();
  const response = await addDeal(post('payments', {
    referralId, side: 'buy', status: 'under_contract', expectedAmountCents: 0, usedAssignedAgent: true,
  }));
  expect(response.status).toBe(201);
  expect(await Notification.countDocuments({ referralId, userId: admin.id })).toBe(1);

  const sync = await setStatus(post(`referrals/${referralId}/status`, {
    status: 'Under Contract', side: 'buy', source: 'referral_detail', createNewDeal: false,
    contractDetails: {
      dealSide: 'buy', propertyAddress: '123 Main St', propertyCity: 'Denver', propertyState: 'CO',
      propertyPostalCode: '80202', contractPrice: 450000, agentCommissionPercentage: 3, referralFeePercentage: 0,
    },
  }), { params: { id: referralId } });
  expect(sync.status).toBe(200);
  expect(await Payment.countDocuments({ referralId })).toBe(1);

  mockActor = admin;
  const bell = await getAdminNotifications(new NextRequest('http://localhost/api/admin/notifications'));
  const { notifications } = await bell.json();
  expect(notifications.filter((alert: { referralId: string }) => alert.referralId === referralId)).toMatchObject([{
    type: 'status_change', actorRole: actor.role, actorName: actor.name, borrowerName: 'Jamie Buyer', readAt: null,
    content: `${actor.name} changed status from Active Lead to Under Contract for Jamie Buyer`,
  }]);
});

it('alerts for a second contract without claiming the overall referral changed status', async () => {
  mockActor = agent;
  const referralId = await makeReferral({ status: 'Under Contract', buyStatus: 'Under Contract' });
  const response = await addDeal(post('payments', { referralId, status: 'under_contract', expectedAmountCents: 0 }));
  expect(response.status).toBe(201);
  expect(await Notification.find({ referralId }).lean()).toMatchObject([{
    actorRole: 'agent', type: 'status_change', content: expect.stringMatching(/buy-side.*Under Contract/),
  }]);
});

it('alerts for a sale entered through the status route when the purchase is already closed', async () => {
  mockActor = agent;
  const id = await makeReferral({
    clientType: 'Both', status: 'Closed', buyStatus: 'Closed', sellStatus: 'Active Lead', sellSideAgent: agentId,
  });
  const response = await setStatus(post(`referrals/${id}/status`, {
    status: 'Under Contract', side: 'sell', createNewDeal: true,
  }), { params: { id } });
  expect(response.status).toBe(200);
  expect(await Notification.find({ referralId: id }).lean()).toMatchObject([{
    actorRole: 'agent', type: 'status_change', content: expect.stringMatching(/sell-side.*Under Contract/),
  }]);
});

it.each([
  { status: 'under_contract', usedAssignedAgent: false },
  { status: 'closed', usedAssignedAgent: true },
])('skips contract alerts for $status with assigned agent $usedAssignedAgent', async (deal) => {
  mockActor = admin;
  const referralId = await makeReferral();
  const response = await addDeal(post('payments', { referralId, expectedAmountCents: 0, ...deal }));
  expect(response.status).toBe(201);
  expect(await Notification.countDocuments({ referralId })).toBe(0);
});
