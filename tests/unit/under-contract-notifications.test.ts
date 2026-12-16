/** @jest-environment node */
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { NextRequest } from 'next/server';

import { GET as getAdminNotifications } from '@/app/api/admin/notifications/route';
import { PATCH as editDeal, POST as addDeal } from '@/app/api/payments/route';
import { POST as setStatus } from '@/app/api/referrals/[id]/status/route';
import { generateAndReconcileAdminTasks } from '@/lib/server/admin-task-reconciler';
import { AdminTask, type AdminTaskLean } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { Notification } from '@/models/notification';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/auth', () => ({ getCurrentSession: async () => ({ user: mockActor }) }));
jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));
jest.mock('@/lib/server/mock-fub-send', () => ({ sendOnPair: jest.fn() }));
jest.setTimeout(60_000);

const agent = { id: String(new Types.ObjectId()), role: 'agent', name: 'Alex Agent' };
const admin = { id: String(new Types.ObjectId()), role: 'admin', name: 'Avery Admin' };
let mockActor = agent;
let mongo: MongoMemoryServer;
const agentId = new Types.ObjectId();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await AdminTask.init();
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

function openTasks(referralId: string) {
  return AdminTask.find({ referralId, status: 'open' }).sort({ ruleKey: 1 }).lean<AdminTaskLean[]>();
}

const standardChecklist = [
  'uc_check_in_midway', 'uc_congratulations_agent', 'uc_save_contract_gdrive', 'uc_update_realtor_audit',
];

it.each(['AHA_OOS', 'AHA', 'AGIT'])('creates the same %s tasks as a direct admin status change', async (ahaDesignation) => {
  const agentUser = { ...agent, id: String(new Types.ObjectId()) };
  const assigned = await Agent.create({
    userId: agentUser.id, name: agentUser.name, email: `${ahaDesignation}@example.test`, ahaDesignation,
  });
  const fields = { assignedAgent: assigned._id, buySideAgent: assigned._id };
  const adminReferralId = await makeReferral(fields);
  const agentReferralId = await makeReferral(fields);
  await generateAndReconcileAdminTasks({ referralId: agentReferralId, trigger: 'referral.status_changed' });
  const checkIns = await openTasks(agentReferralId);
  expect(checkIns.length).toBeGreaterThan(0);

  mockActor = admin;
  const status = { status: 'Under Contract', side: 'buy', createNewDeal: false };
  const direct = await setStatus(post(`referrals/${adminReferralId}/status`, status), { params: { id: adminReferralId } });
  expect(direct.status).toBe(200);
  const expected = await openTasks(adminReferralId);
  expect(expected.filter(task => !task.paymentId).map(task => task.ruleKey)).toEqual(
    ahaDesignation === 'AHA_OOS' ? standardChecklist : ['aha_uc_congratulations_call']
  );

  mockActor = agentUser;
  const deal = await addDeal(post('payments', {
    referralId: agentReferralId, side: 'buy', status: 'under_contract', expectedAmountCents: 0,
  }));
  expect(deal.status).toBe(201);
  const saved = await openTasks(agentReferralId);
  const schedule = (tasks: AdminTaskLean[]) => tasks.map(task => [task.ruleKey, task.dueAt, Boolean(task.paymentId)]);
  expect(schedule(saved)).toEqual(schedule(expected));
  expect(await AdminTask.countDocuments({
    _id: { $in: checkIns.map(task => task._id) }, status: 'dismissed', dismissedBy: mockActor.id,
  })).toBe(checkIns.length);

  const sync = await setStatus(post(`referrals/${agentReferralId}/status`, status), { params: { id: agentReferralId } });
  expect(sync.status).toBe(200);
  await generateAndReconcileAdminTasks({ referralId: agentReferralId, trigger: 'referral.agent_assigned' });
  expect((await openTasks(agentReferralId)).map(task => task._id)).toEqual(saved.map(task => task._id));
});

it('preserves completed work and gives a second agent-origin deal its own closing deadlines', async () => {
  mockActor = agent;
  const referralId = await makeReferral({ origin: 'agent' });
  for (const closingDate of ['2027-01-15', '2027-02-15']) {
    const result = await addDeal(post('payments', {
      referralId, status: 'under_contract', expectedAmountCents: 0, closingDate,
    }));
    expect(result.status).toBe(201);
    const sync = await setStatus(post(`referrals/${referralId}/status`, {
      status: 'Under Contract', side: 'buy', createNewDeal: false,
    }), { params: { id: referralId } });
    expect(sync.status).toBe(200);
    if (closingDate === '2027-01-15') {
      const completed = await AdminTask.updateOne({ referralId, ruleKey: 'uc_save_contract_gdrive' }, {
        $set: { status: 'completed', completedAt: new Date() },
      });
      expect(completed.modifiedCount).toBe(1);
    }
  }
  await generateAndReconcileAdminTasks({ referralId, trigger: 'referral.timeline_changed' });
  const tasks = await openTasks(referralId);
  expect(tasks.filter(task => !task.paymentId).map(task => task.ruleKey))
    .toEqual(standardChecklist.filter(key => key !== 'uc_save_contract_gdrive'));
  expect(tasks.filter(task => task.ruleKey === 'uc_call_confirm_closing').map(task => task.dueAt?.toISOString()).sort())
    .toEqual(['2027-01-12T15:00:00.000Z', '2027-02-12T15:00:00.000Z']);
  expect(tasks.some(task => task.ruleKey === 'uc_confirm_referral_fee')).toBe(false);
});

it('uses a fresh task cycle when an agent moves a closed deal back Under Contract', async () => {
  mockActor = agent;
  const previousEntry = new Date('2024-02-01T15:00:00Z');
  const referralId = await makeReferral({ status: 'Closed', buyStatus: 'Closed', sla: { lastUnderContractAt: previousEntry } });
  const deal = await Payment.create({ referralId, side: 'buy', agentId, usedAssignedAgent: true, status: 'closed', expectedAmountCents: 0 });
  const response = await editDeal(new NextRequest('http://localhost/api/payments', {
    method: 'PATCH', body: JSON.stringify({ id: String(deal._id), status: 'under_contract' }),
  }));
  expect(response.status).toBe(200);
  const checklist = (await openTasks(referralId)).filter(task => !task.paymentId);
  expect(checklist.map(task => task.ruleKey)).toEqual(standardChecklist);
  expect(checklist[0].cycleKey).not.toBe(`entry-${previousEntry.getTime()}`);
});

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
  const entry = new Date('2026-11-01T15:00:00Z');
  const referralId = await makeReferral({ status: 'Under Contract', buyStatus: 'Under Contract', statusLastUpdated: entry });
  const response = await addDeal(post('payments', { referralId, status: 'under_contract', expectedAmountCents: 0 }));
  expect(response.status).toBe(201);
  // A prior deal could have missed its referral checklist before the fix.
  const checklist = (await openTasks(referralId)).filter(task => !task.paymentId);
  expect(checklist.map(task => task.ruleKey)).toEqual(standardChecklist);
  expect(checklist.every(task => task.cycleKey === `entry-${entry.getTime()}`)).toBe(true);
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
  const tasks = await openTasks(id);
  expect(tasks.length).toBeGreaterThan(0);
  expect(tasks.every(task => task.paymentId)).toBe(true);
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
  expect((await openTasks(referralId)).filter(task => !task.paymentId)).toEqual([]);
  expect(await Notification.countDocuments({ referralId })).toBe(0);
});
