/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';

import { getEffectiveDueDate } from '@/lib/admin-task-timeliness';
import { reconcileClosingAdminTasks, reconcileScheduledClosingTasks } from '@/lib/server/closing-task-reconciler';
import { AdminTask, type AdminTaskLean } from '@/models/admin-task';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/models/admin-task', () => ({
  AdminTask: { find: jest.fn(), updateOne: jest.fn(), findOneAndUpdate: jest.fn(), distinct: jest.fn() },
}));
jest.mock('@/models/payment', () => ({ Payment: { find: jest.fn(), distinct: jest.fn() } }));
jest.mock('@/models/referral', () => ({ Referral: { findById: jest.fn(), find: jest.fn(), updateOne: jest.fn() } }));

type TestDeal = {
  _id: Types.ObjectId;
  referralId: Types.ObjectId;
  status: string;
  createdAt: Date;
  underContractDate: Date;
  closingDate: Date | null;
  side: 'buy' | 'sell';
  propertyAddress: string;
  expectedAmountCents: number;
  receivedAmountCents: number;
  referralFeeBasisPoints: number;
  usedAssignedAgent: boolean;
  agentAttribution?: string | null;
  agentId?: { ahaDesignation: string };
};

type TestReferral = {
  _id: Types.ObjectId;
  origin: string;
  createdAt: Date;
  deletedAt?: Date | null;
  closingTasksReconciledAt?: Date | null;
  assignedAgent?: { ahaDesignation: string };
};

type Filter = Record<string, unknown>;
type Update = { $set?: Record<string, unknown>; $setOnInsert?: Record<string, unknown>; $unset?: Record<string, unknown> };

const referralId = new Types.ObjectId('000000000000000000000001');
const originalClosing = new Date('2026-09-15T06:00:00.000Z');
const contractDate = new Date('2026-08-01T19:00:00.000Z');
let referrals: TestReferral[];
let deals: TestDeal[];
let tasks: AdminTaskLean[];

const taskFind = AdminTask.find as jest.Mock;
const taskUpdate = AdminTask.updateOne as jest.Mock;
const taskUpsert = AdminTask.findOneAndUpdate as jest.Mock;
const taskDistinct = AdminTask.distinct as jest.Mock;
const paymentFind = Payment.find as jest.Mock;
const paymentDistinct = Payment.distinct as jest.Mock;
const referralFind = Referral.findById as jest.Mock;
const referralBatchFind = Referral.find as jest.Mock;
const referralUpdate = Referral.updateOne as jest.Mock;

function matches(record: object, filter: Filter): boolean {
  const fields = record as Record<string, unknown>;
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') return (expected as Filter[]).some((condition) => matches(record, condition));
    const value = fields[key];
    if (expected === null) return value === null || value === undefined;
    if (expected && typeof expected === 'object' && '$in' in expected) {
      return (expected.$in as unknown[]).some((item) => String(item) === String(value));
    }
    if (expected && typeof expected === 'object' && '$lt' in expected) {
      return value instanceof Date && expected.$lt instanceof Date && value.getTime() < expected.$lt.getTime();
    }
    return String(value) === String(expected);
  });
}

function query<T>(value: T) {
  let selected = value;
  const result = {
    select: jest.fn<() => unknown>(),
    populate: jest.fn<() => unknown>(),
    sort: jest.fn<(ordering: Record<string, number>) => unknown>(),
    limit: jest.fn<(maximum: number) => unknown>(),
    lean: jest.fn<() => Promise<T>>(),
  };
  result.select.mockReturnValue(result);
  result.populate.mockReturnValue(result);
  result.sort.mockImplementation((ordering) => {
    if (Array.isArray(selected)) {
      selected = [...selected].sort((left, right) => {
        for (const [key, direction] of Object.entries(ordering)) {
          const a = left[key] instanceof Date ? left[key].getTime() : left[key];
          const b = right[key] instanceof Date ? right[key].getTime() : right[key];
          if (a == null && b == null) continue;
          if (a == null) return -direction;
          if (b == null) return direction;
          const difference = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
          if (difference) return difference * direction;
        }
        return 0;
      }) as T;
    }
    return result;
  });
  result.limit.mockImplementation((maximum) => {
    if (Array.isArray(selected)) selected = selected.slice(0, maximum) as T;
    return result;
  });
  result.lean.mockImplementation(async () => selected);
  return result;
}

function makeDeal(overrides: Partial<TestDeal> = {}): TestDeal {
  return {
    _id: new Types.ObjectId(),
    referralId,
    status: 'under_contract',
    createdAt: contractDate,
    underContractDate: contractDate,
    closingDate: originalClosing,
    side: 'buy',
    propertyAddress: '100 Main Street',
    expectedAmountCents: 250_000,
    receivedAmountCents: 0,
    referralFeeBasisPoints: 2500,
    usedAssignedAgent: true,
    ...overrides,
  };
}

function makeTask(deal: TestDeal, ruleKey: string, overrides: Partial<AdminTaskLean> = {}): AdminTaskLean {
  return {
    _id: new Types.ObjectId(),
    referralId: deal.referralId,
    paymentId: deal._id,
    ruleKey,
    cycleKey: `deal-${deal._id}`,
    title: 'Existing task',
    status: 'open',
    dueAt: new Date('2026-09-01T14:00:00.000Z'),
    createdAt: deal.createdAt,
    updatedAt: deal.createdAt,
    createdBy: 'system',
    ...overrides,
  };
}

function taskFor(deal: TestDeal, ruleKey: string): AdminTaskLean {
  const task = tasks.find((item) => String(item.paymentId) === String(deal._id) && item.ruleKey === ruleKey);
  if (!task) throw new Error(`Missing task for ${ruleKey} on ${deal._id}`);
  return task;
}

beforeEach(() => {
  jest.clearAllMocks();
  referrals = [{ _id: referralId, origin: 'admin', createdAt: contractDate }];
  deals = [makeDeal()];
  tasks = [];
  referralFind.mockImplementation((id: unknown) => query(referrals.find((item) => String(item._id) === String(id)) ?? null));
  referralBatchFind.mockImplementation((filter: unknown) => query(referrals.filter((item) => matches(item, filter as Filter)).map((item) => ({ ...item }))));
  referralUpdate.mockImplementation(async (filter: unknown, update: unknown) => {
    const referral = referrals.find((item) => matches(item, filter as Filter));
    if (!referral) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(referral, (update as Update).$set);
    return { matchedCount: 1, modifiedCount: 1 };
  });
  paymentFind.mockImplementation((filter: unknown) => query(deals.filter((item) => matches(item, filter as Filter)).map((item) => ({ ...item }))));
  taskFind.mockImplementation((filter: unknown) => query(tasks.filter((item) => matches(item, filter as Filter)).map((item) => ({ ...item }))));
  taskUpdate.mockImplementation(async (filter: unknown, update: unknown) => {
    const task = tasks.find((item) => matches(item, filter as Filter));
    if (!task) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(task, (update as Update).$set);
    for (const key of Object.keys((update as Update).$unset ?? {})) {
      delete (task as unknown as Record<string, unknown>)[key];
    }
    return { matchedCount: 1, modifiedCount: 1 };
  });
  taskUpsert.mockImplementation(async (filter: unknown, update: unknown) => {
    const existing = tasks.find((item) => matches(item, filter as Filter));
    if (existing) return { ...existing };
    const inserted = {
      _id: new Types.ObjectId(),
      createdAt: contractDate,
      updatedAt: contractDate,
      ...(update as Update).$setOnInsert,
    } as AdminTaskLean;
    tasks.push(inserted);
    return { ...inserted };
  });
  paymentDistinct.mockImplementation(async (_field: unknown, filter: unknown) =>
    deals.filter((item) => matches(item, filter as Filter)).map((item) => item.referralId));
  taskDistinct.mockImplementation(async (_field: unknown, filter: unknown) =>
    tasks.filter((item) => matches(item, filter as Filter)).map((item) => item.referralId));
});

describe('reconcileClosingAdminTasks', () => {
  it('moves existing open tasks when closing changes without changing their IDs or adding duplicates', async () => {
    const deal = deals[0];
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const initialIds = tasks.map((task) => String(task._id)).sort();
    const documents = taskFor(deal, 'uc_confirm_cda_w9_wiring');
    expect(documents.dueAt?.toISOString()).toBe('2026-09-08T14:00:00.000Z');

    deal.closingDate = new Date('2026-09-25T06:00:00.000Z');
    await reconcileClosingAdminTasks({ referralId: String(referralId), actorId: 'admin-1' });
    await reconcileClosingAdminTasks({ referralId: String(referralId), actorId: 'admin-1' });

    expect(tasks.map((task) => String(task._id)).sort()).toEqual(initialIds);
    expect(documents.dueAt?.toISOString()).toBe('2026-09-18T14:00:00.000Z');
    expect(documents.updatedBy).toBe('admin-1');
    expect(taskFor(deal, 'uc_confirm_referral_fee').dueAt?.toISOString()).toBe('2026-10-05T14:00:00.000Z');
  });

  it('preserves completed and dismissed work while leaving manual due dates and snoozes intact', async () => {
    const deal = deals[0];
    const done = makeTask(deal, 'uc_confirm_cda_w9_wiring', {
      status: 'completed', completedAt: new Date('2026-09-02T19:00:00.000Z'), completedBy: 'admin-1',
    });
    const dismissed = makeTask(deal, 'uc_call_confirm_closing', {
      status: 'dismissed', dismissedAt: new Date('2026-09-03T19:00:00.000Z'), dismissedBy: 'admin-2',
    });
    const manuallyScheduled = makeTask(deal, 'uc_congrats_call_post_closing', {
      dueAtOverride: new Date('2026-10-01T15:00:00.000Z'),
      snoozedUntil: new Date('2026-10-02T15:00:00.000Z'),
    });
    tasks.push(done, dismissed, manuallyScheduled);
    const doneBefore = { ...done };
    const dismissedBefore = { ...dismissed };
    deal.closingDate = new Date('2026-09-25T06:00:00.000Z');

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(done).toEqual(doneBefore);
    expect(dismissed).toEqual(dismissedBefore);
    expect(manuallyScheduled.dueAt?.toISOString()).toBe('2026-09-26T14:00:00.000Z');
    expect(manuallyScheduled.dueAtOverride?.toISOString()).toBe('2026-10-01T15:00:00.000Z');
    expect(manuallyScheduled.snoozedUntil?.toISOString()).toBe('2026-10-02T15:00:00.000Z');
  });

  it('keeps buy and sell dates independent and identifies each deal in its task description', async () => {
    const buy = deals[0];
    const sell = makeDeal({ side: 'sell', closingDate: new Date('2026-10-15T06:00:00.000Z'), propertyAddress: '200 Oak Street' });
    deals.push(sell);
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const buyDocuments = taskFor(buy, 'uc_confirm_cda_w9_wiring');
    const sellDocuments = taskFor(sell, 'uc_confirm_cda_w9_wiring');
    const sellBefore = { ...sellDocuments };

    buy.closingDate = new Date('2026-09-20T06:00:00.000Z');
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(buy._id) });

    expect(buyDocuments.dueAt?.toISOString()).toBe('2026-09-13T14:00:00.000Z');
    expect(buyDocuments.description).toBe('Buy side · 100 Main Street');
    expect(sellDocuments).toEqual(sellBefore);
    expect(sellDocuments.dueAt?.toISOString()).toBe('2026-10-08T14:00:00.000Z');
    expect(sellDocuments.description).toBe('Sell side · 200 Oak Street');
    expect(tasks).toHaveLength(12);
  });

  it('preserves post-closing work and dismisses obsolete pre-closing tasks after closing', async () => {
    const deal = deals[0];
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const congratulationsId = String(taskFor(deal, 'uc_congrats_call_post_closing')._id);
    deal.status = 'closed';

    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id), actorId: 'admin-1' });

    for (const key of ['uc_confirm_cda_w9_wiring', 'uc_call_confirm_closing', 'uc_change_deal_closed']) {
      expect(taskFor(deal, key).status).toBe('dismissed');
      expect(taskFor(deal, key).dismissedBy).toBe('admin-1');
    }
    expect(String(taskFor(deal, 'uc_congrats_call_post_closing')._id)).toBe(congratulationsId);
    expect(taskFor(deal, 'uc_congrats_call_post_closing').status).toBe('open');
    expect(taskFor(deal, 'uc_update_49_agents_map').status).toBe('open');
    expect(taskFor(deal, 'uc_confirm_referral_fee').status).toBe('open');
  });

  it('keeps collecting a partial payment and stops the fee task when the balance is received', async () => {
    const deal = deals[0];
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    deal.status = 'paid';
    deal.receivedAmountCents = 100_000;
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });
    expect(taskFor(deal, 'uc_confirm_referral_fee').status).toBe('open');

    deal.receivedAmountCents = 250_000;
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });
    expect(taskFor(deal, 'uc_confirm_referral_fee').status).toBe('dismissed');
    expect(taskFor(deal, 'uc_congrats_call_post_closing').status).toBe('open');
  });

  it.each(['terminated', 'deleted', 'outside-agent', 'deleted-referral'])(
    'dismisses open tasks after %s cleanup without altering completed history',
    async (change) => {
      const deal = deals[0];
      await reconcileClosingAdminTasks({ referralId: String(referralId) });
      const done = taskFor(deal, 'uc_confirm_cda_w9_wiring');
      done.status = 'completed';
      done.completedAt = new Date('2026-09-08T19:00:00.000Z');
      const doneBefore = { ...done };
      if (change === 'terminated') deal.status = 'terminated';
      if (change === 'deleted') deals = [];
      if (change === 'outside-agent') deal.usedAssignedAgent = false;
      if (change === 'deleted-referral') referrals[0].deletedAt = new Date();

      await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });

      expect(done).toEqual(doneBefore);
      expect(tasks.filter((task) => task !== done).every((task) => task.status === 'dismissed')).toBe(true);
      expect(tasks).toHaveLength(6);
    }
  );

  it('upgrades legacy tasks in place and associates prior contracts with their original deals', async () => {
    const oldDeal = deals[0];
    oldDeal.status = 'terminated';
    const current = makeDeal({ createdAt: new Date('2026-08-20T19:00:00.000Z'), underContractDate: new Date('2026-08-20T19:00:00.000Z') });
    deals.push(current);
    const oldCompleted = makeTask(oldDeal, 'uc_confirm_cda_w9_wiring', {
      paymentId: undefined,
      cycleKey: `entry-${contractDate.getTime()}`,
      status: 'completed',
      completedAt: new Date('2026-08-15T19:00:00.000Z'),
    });
    const currentLegacy = makeTask(current, 'uc_confirm_cda_w9_wiring', {
      paymentId: undefined,
      cycleKey: `entry-${current.createdAt.getTime()}`,
      dueAtOverride: new Date('2026-09-10T15:00:00.000Z'),
    });
    tasks.push(oldCompleted, currentLegacy);
    const originalId = String(currentLegacy._id);
    const oldDue = oldCompleted.dueAt;

    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(String(taskFor(current, 'uc_confirm_cda_w9_wiring')._id)).toBe(originalId);
    expect(currentLegacy.cycleKey).toBe(`deal-${current._id}`);
    expect(currentLegacy.dueAt?.toISOString()).toBe('2026-09-08T14:00:00.000Z');
    expect(currentLegacy.dueAtOverride?.toISOString()).toBe('2026-09-10T15:00:00.000Z');
    expect(String(oldCompleted.paymentId)).toBe(String(oldDeal._id));
    expect(oldCompleted.status).toBe('completed');
    expect(oldCompleted.dueAt).toEqual(oldDue);
    expect(tasks).toHaveLength(7);
  });

  it('keeps missing-date tasks on their fallback until an actual closing date is entered', async () => {
    const deal = deals[0];
    deal.closingDate = null;
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const documents = taskFor(deal, 'uc_confirm_cda_w9_wiring');
    expect(documents.dueAt?.toISOString()).toBe('2026-08-24T14:00:00.000Z');
    deal.closingDate = originalClosing;

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(documents.dueAt?.toISOString()).toBe('2026-09-08T14:00:00.000Z');
    expect(tasks).toHaveLength(6);
  });

  it('promotes a legacy manually edited deadline to an override that stays effective after rescheduling', async () => {
    const deal = deals[0];
    const manualDue = new Date('2026-08-25T18:00:00.000Z');
    const legacy = makeTask(deal, 'uc_confirm_cda_w9_wiring', {
      paymentId: undefined,
      cycleKey: `entry-${contractDate.getTime()}`,
      dueAt: manualDue,
    });
    tasks.push(legacy);

    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    expect(legacy.dueAt?.toISOString()).toBe('2026-09-08T14:00:00.000Z');
    expect(legacy.dueAtOverride).toEqual(manualDue);
    expect(getEffectiveDueDate(legacy)).toEqual(manualDue);
    deal.closingDate = new Date('2026-10-15T06:00:00.000Z');

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(legacy.dueAt?.toISOString()).toBe('2026-10-08T14:00:00.000Z');
    expect(getEffectiveDueDate(legacy)).toEqual(manualDue);
  });

  it('reschedules a canonical legacy deadline without converting it into a manual override', async () => {
    const deal = deals[0];
    const legacy = makeTask(deal, 'uc_confirm_cda_w9_wiring', {
      paymentId: undefined,
      cycleKey: `entry-${contractDate.getTime()}`,
      dueAt: new Date('2026-08-24T14:00:00.000Z'),
    });
    tasks.push(legacy);

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(legacy.dueAt?.toISOString()).toBe('2026-09-08T14:00:00.000Z');
    expect(legacy.dueAtOverride).toBeUndefined();
    expect(getEffectiveDueDate(legacy)).toEqual(legacy.dueAt);
  });

  it('does not attach an old completed legacy task to an unrelated replacement contract', async () => {
    const replacement = deals[0];
    replacement.createdAt = new Date('2026-09-01T19:00:00.000Z');
    replacement.underContractDate = replacement.createdAt;
    const historical = makeTask(replacement, 'uc_confirm_cda_w9_wiring', {
      paymentId: undefined,
      cycleKey: `entry-${contractDate.getTime()}`,
      status: 'completed',
      completedAt: new Date('2026-08-15T19:00:00.000Z'),
    });
    tasks.push(historical);
    const historicalBefore = { ...historical };

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(historical).toEqual(historicalBefore);
    expect(taskFor(replacement, 'uc_confirm_cda_w9_wiring').status).toBe('open');
    expect(String(taskFor(replacement, 'uc_confirm_cda_w9_wiring')._id)).not.toBe(String(historical._id));
  });

  it.each(['terminated', 'closed'])('reopens only automatically dismissed tasks when a %s deal resumes', async (status) => {
    const deal = deals[0];
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const manualDismissal = taskFor(deal, 'uc_call_confirm_closing');
    manualDismissal.status = 'dismissed';
    manualDismissal.dismissedBy = 'admin-1';
    manualDismissal.dismissedAt = new Date('2026-09-01T19:00:00.000Z');
    const manualBefore = { ...manualDismissal };
    const documents = taskFor(deal, 'uc_confirm_cda_w9_wiring');
    const documentId = String(documents._id);
    deal.status = status;
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });
    expect(documents.status).toBe('dismissed');
    expect(documents.closingAutoDismissed).toBe(true);

    deal.status = 'under_contract';
    deal.closingDate = new Date('2026-10-15T06:00:00.000Z');
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });

    expect(String(documents._id)).toBe(documentId);
    expect(documents.status).toBe('open');
    expect(documents.dueAt?.toISOString()).toBe('2026-10-08T14:00:00.000Z');
    expect(documents.closingAutoDismissed).toBeUndefined();
    expect(documents.dismissedAt).toBeUndefined();
    expect(documents.dismissedBy).toBeUndefined();
    expect(manualDismissal).toEqual(manualBefore);
    expect(tasks).toHaveLength(6);
  });

  it('restores an automatically dismissed fee task when a closed deal fee is corrected from zero', async () => {
    const deal = deals[0];
    await reconcileClosingAdminTasks({ referralId: String(referralId) });
    const fee = taskFor(deal, 'uc_confirm_referral_fee');
    const originalId = String(fee._id);
    deal.status = 'closed';
    deal.expectedAmountCents = 0;
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });
    expect(fee.status).toBe('dismissed');
    expect(fee.closingAutoDismissed).toBe(true);

    deal.expectedAmountCents = 250_000;
    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });

    expect(String(fee._id)).toBe(originalId);
    expect(fee.status).toBe('open');
    expect(fee.closingAutoDismissed).toBeUndefined();
    expect(fee.dismissedAt).toBeUndefined();
  });

  it('uses the assigned deal agent to choose the AHA/AGIT closing survey task', async () => {
    const deal = deals[0];
    deal.agentId = { ahaDesignation: 'AGIT' };

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(tasks).toHaveLength(1);
    expect(taskFor(deal, 'aha_closed_congrats_survey').dueAt?.toISOString()).toBe('2026-09-16T14:00:00.000Z');
  });

  it('does not manufacture tasks for an old closed deal on an unrelated reconciliation', async () => {
    deals[0].status = 'closed';

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(tasks).toHaveLength(0);
  });

  it('does not manufacture new work from only resolved task history on an old closed deal', async () => {
    const deal = deals[0];
    deal.status = 'closed';
    const completed = makeTask(deal, 'uc_confirm_cda_w9_wiring', { status: 'completed' });
    tasks.push(completed);

    await reconcileClosingAdminTasks({ referralId: String(referralId) });

    expect(tasks).toEqual([completed]);
  });

  it('creates appropriate follow-up work when the edited deal is explicitly closed', async () => {
    const deal = deals[0];
    deal.status = 'closed';

    await reconcileClosingAdminTasks({ referralId: String(referralId), paymentId: String(deal._id) });

    expect(tasks.map((task) => task.ruleKey).sort()).toEqual([
      'uc_confirm_referral_fee', 'uc_congrats_call_post_closing', 'uc_update_49_agents_map',
    ]);
  });
});

describe('reconcileScheduledClosingTasks', () => {
  it('repairs imported active deals and open-task referrals once each, including deleted-deal cleanup', async () => {
    const secondId = new Types.ObjectId('000000000000000000000002');
    referrals.push({ _id: secondId, origin: 'admin', createdAt: contractDate });
    const removed = makeDeal({ referralId: secondId });
    const orphanTask = makeTask(removed, 'uc_confirm_cda_w9_wiring');
    tasks.push(orphanTask);
    deals.push(makeDeal());

    const result = await reconcileScheduledClosingTasks();

    expect(result).toEqual({ processed: 2, failed: 0 });
    expect(referralFind).toHaveBeenCalledTimes(2);
    expect(referralFind).toHaveBeenCalledWith(String(referralId));
    expect(referralFind).toHaveBeenCalledWith(String(secondId));
    expect(orphanTask.status).toBe('dismissed');
    expect(tasks.filter((task) => task.status === 'open')).toHaveLength(12);
    expect(referralUpdate).toHaveBeenCalledTimes(2);
    expect(referralUpdate).toHaveBeenCalledWith(
      { _id: referralId },
      { $set: { closingTasksReconciledAt: expect.any(Date) } },
      { timestamps: false }
    );

    expect(await reconcileScheduledClosingTasks()).toEqual({ processed: 0, failed: 0 });
    expect(referralFind).toHaveBeenCalledTimes(2);
  });

  it('bounds a run to fifty referrals and leaves the remainder eligible for the next run', async () => {
    for (let index = 0; index < 50; index += 1) {
      const id = new Types.ObjectId();
      referrals.push({ _id: id, origin: 'admin', createdAt: contractDate });
      deals.push(makeDeal({ referralId: id }));
    }

    expect(await reconcileScheduledClosingTasks()).toEqual({ processed: 50, failed: 0 });
    expect(referralFind).toHaveBeenCalledTimes(50);
    expect(referrals.filter((referral) => referral.closingTasksReconciledAt)).toHaveLength(50);

    expect(await reconcileScheduledClosingTasks()).toEqual({ processed: 1, failed: 0 });
    expect(referralFind).toHaveBeenCalledTimes(51);
  });

  it('counts a failed referral and continues processing, leaving the failed referral eligible for retry', async () => {
    const secondId = new Types.ObjectId('000000000000000000000002');
    referrals.push({ _id: secondId, origin: 'admin', createdAt: contractDate });
    deals.push(makeDeal({ referralId: secondId }));
    referralFind.mockImplementationOnce(() => { throw new Error('Temporary database failure'); });
    const loggedError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      expect(await reconcileScheduledClosingTasks()).toEqual({ processed: 1, failed: 1 });
      expect(referrals[0].closingTasksReconciledAt).toBeUndefined();
      expect(referrals[1].closingTasksReconciledAt).toBeInstanceOf(Date);
      expect(loggedError).toHaveBeenCalledTimes(1);
      expect(await reconcileScheduledClosingTasks()).toEqual({ processed: 1, failed: 0 });
    } finally {
      loggedError.mockRestore();
    }
  });
});
