/** @jest-environment node */

import { formatInTimeZone } from 'date-fns-tz';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';

import { ADMIN_TASK_TIME_ZONE, getMountainDayKey } from '@/lib/admin-task-day';
import { reconcileClosingAdminTasks } from '@/lib/server/closing-task-reconciler';
import { resolveSurveyTask } from '@/lib/server/survey-task';
import { AdminTask } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

let database: MongoMemoryServer;
const agentId = new Types.ObjectId();
const lender = new Types.ObjectId();
const agit = new Types.ObjectId();

beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  // Include real index creation so the concurrent close check reflects production behavior.
  await AdminTask.init();
  await Agent.collection.insertMany([
    { _id: agentId, ahaDesignation: 'AHA', email: 'agent@example.com' },
    { _id: agit, ahaDesignation: 'AGIT', email: 'other@example.com' },
  ]);
  await LenderMC.collection.insertOne({ _id: lender, email: 'mc@example.com' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

async function fixture(referralFields: object = {}, paymentFields: object = {}) {
  const referralId = new Types.ObjectId();
  const paymentId = new Types.ObjectId();
  const createdAt = new Date('2024-01-01T15:00:00Z');
  await Referral.collection.insertOne({
    _id: referralId, createdAt, assignedAgent: agentId, lender, clientType: 'Buyer',
    origin: 'admin', ...referralFields,
  });
  await Payment.collection.insertOne({
    _id: paymentId, referralId, createdAt, status: 'closed', usedAssignedAgent: true,
    usedAfc: true, agentId, side: 'buy', closingDate: createdAt, ...paymentFields,
  });
  const ids = { referralId: String(referralId), paymentId: String(paymentId) };
  return {
    referralId, paymentId,
    query: { referralId, paymentId, ruleKey: 'send_surveys' },
    reconcile: (newlyClosed = false) => reconcileClosingAdminTasks({ ...ids, newlyClosed }),
    resolve: (action: 'sent' | 'skipped' | 'restored') => resolveSurveyTask({
      referralId: ids.referralId, dealId: ids.paymentId, actorId: 'tester', action,
    }),
  };
}

it('creates one task on the day a closing is recorded and never backfills on ordinary updates', async () => {
  const { query, reconcile, resolve, paymentId } = await fixture();
  await reconcile();
  expect(await AdminTask.countDocuments(query)).toBe(0);
  await Promise.all([reconcile(true), reconcile(true)]);
  const tasks = await AdminTask.find(query);
  expect(tasks).toHaveLength(1);
  const [task] = tasks;
  expect(task).toMatchObject({ title: 'Send surveys', status: 'open', category: 'communication' });
  expect(formatInTimeZone(task.dueAt, ADMIN_TASK_TIME_ZONE, 'yyyy-MM-dd HH:mm'))
    .toBe(getMountainDayKey(task.createdAt) + ' 08:00');
  await Payment.updateOne({ _id: paymentId }, { $set: { status: 'paid' } });
  await reconcile();
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'open', dueAt: task.dueAt });
  await resolve('sent');
  await reconcile();
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'completed', completedBy: 'tester' });
});

it('keeps the two sides independent, dismisses a skipped deal and restores only that task', async () => {
  const { referralId, query, reconcile, resolve } = await fixture({ clientType: 'Both' });
  const sale = new Types.ObjectId();
  await Payment.collection.insertOne({
    _id: sale, referralId, createdAt: new Date(), status: 'closed', side: 'sell', agentId, usedAssignedAgent: true,
  });
  await reconcile(true);
  const saleQuery = { ...query, paymentId: sale };
  expect(await AdminTask.countDocuments(saleQuery)).toBe(0);
  await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(sale), newlyClosed: true });
  await Referral.updateOne({ _id: referralId }, { $push: { surveySkips: {
    dealId: String(query.paymentId), skippedAt: new Date(), skippedBy: new Types.ObjectId(),
  } } });
  await resolve('skipped');
  await reconcile();
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'dismissed', dismissedBy: 'tester' });
  expect(await AdminTask.findOne(saleQuery)).toMatchObject({ status: 'open' });
  await Referral.updateOne({ _id: referralId }, { $set: { surveySkips: [] } });
  await resolve('restored');
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'open' });
  await resolve('sent');
  expect(await AdminTask.findOne(saleQuery)).toMatchObject({ status: 'open' });
});

it('dismisses a reversed closure and reopens the same task on re-closing', async () => {
  const { query, reconcile, paymentId } = await fixture();
  await reconcile(true);
  const original = await AdminTask.findOne(query);
  await Payment.updateOne({ _id: paymentId }, { $set: { status: 'under_contract' } });
  await reconcile();
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'dismissed' });
  await Payment.updateOne({ _id: paymentId }, { $set: { status: 'closed' } });
  await reconcile(true);
  expect(await AdminTask.findOne(query)).toMatchObject({ status: 'open', _id: original._id });
});

it.each([
  ['agent introductions', { origin: 'agent' }, {}, 0],
  ['AGIT referrals', { assignedAgent: agit }, {}, 0],
  ['AGIT transactions', {}, { agentId: agit }, 0],
  ['client feedback even if neither professional closed', {}, { usedAssignedAgent: false, usedAfcAtClosing: false }, 1],
  ['agent-only client survey', {}, { usedAfcAtClosing: false }, 1],
  ['MC-only client survey', {}, { usedAssignedAgent: false, agentAttribution: 'OUTSIDE_AGENT' }, 1],
] as const)('applies the survey rules for %s', async (_scenario, referral, payment, count) => {
  const { query, reconcile } = await fixture(referral, payment);
  await reconcile(true);
  expect(await AdminTask.countDocuments(query)).toBe(count);
});
