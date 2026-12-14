import { Types } from 'mongoose';

import { closingTaskDueAt, isClosingTaskApplicable } from '@/lib/closing-task-schedule';
import { AHA_UNDER_CONTRACT_RULES, CLOSING_TASK_RULES, UNDER_CONTRACT_RULES } from '@/lib/server/admin-task-rules';
import { surveyOptions, type SurveyPayment, type SurveyReferral } from '@/lib/server/survey-options';
import { SEND_SURVEYS_RULE } from '@/lib/server/survey-task';
import { AdminTask, type AdminTaskLean } from '@/models/admin-task';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

const CLOSING_RULE_KEYS = [...CLOSING_TASK_RULES, SEND_SURVEYS_RULE].map((rule) => rule.ruleKey);
const ACTIVE_DEAL_STATUSES = ['under_contract', 'past_inspection', 'past_appraisal', 'clear_to_close'];

type ClosingReferral = SurveyReferral & {
  _id: Types.ObjectId;
  createdAt: Date;
  deletedAt?: Date | null;
  sla?: { lastUnderContractAt?: Date | null } | null;
};
type ClosingDeal = SurveyPayment & {
  _id: Types.ObjectId;
  underContractDate?: Date | null;
  createdAt: Date;
  expectedAmountCents?: number | null;
  receivedAmountCents?: number | null;
  referralFeeBasisPoints?: number | null;
};

function validDate(value: Date | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function contractEntry(deal: ClosingDeal, referral: ClosingReferral): Date {
  return validDate(deal.underContractDate) ?? validDate(deal.createdAt) ??
    validDate(referral.sla?.lastUnderContractAt) ?? new Date(referral.createdAt);
}

function usesAhaTemplate(deal: ClosingDeal, referral: ClosingReferral): boolean {
  const agent = deal.agentId ?? (deal.side === 'sell' ? referral.sellSideAgent : referral.buySideAgent) ?? referral.assignedAgent;
  return agent?.ahaDesignation === 'AHA' || agent?.ahaDesignation === 'AGIT';
}

/** Match legacy status-entry tasks to the contract created for that entry, not the next closing. */
function legacyDeal(task: AdminTaskLean, deals: ClosingDeal[]): ClosingDeal | undefined {
  const entry = /^entry-(\d+)$/.exec(task.cycleKey);
  const entryTime = entry ? Number(entry[1]) : new Date(task.createdAt).getTime();
  const distance = (deal: ClosingDeal) => Math.min(
    ...[validDate(deal.createdAt), validDate(deal.underContractDate)]
      .filter((date): date is Date => date !== null)
      .map((date) => Math.abs(date.getTime() - entryTime))
  );
  // Status-entry timestamps and deal creation normally differ by milliseconds.
  // A one-day allowance supports date-only contract imports, without transferring
  // an old deleted contract's completed work to a later replacement contract.
  return deals.filter((deal) => {
    const createdAt = validDate(deal.createdAt);
    // A replacement created after this task cannot inherit its completed work.
    const existedForTask = !createdAt || createdAt.getTime() <= new Date(task.createdAt).getTime() + 60_000;
    return existedForTask && distance(deal) <= 24 * 60 * 60 * 1000;
  }).sort((left, right) => {
    return distance(left) - distance(right) || String(left._id).localeCompare(String(right._id));
  })[0];
}

async function dismissTask(task: AdminTaskLean, actorId: string, now: Date): Promise<void> {
  if (task.status !== 'open') return;
  await AdminTask.updateOne({ _id: task._id, status: 'open' }, {
    $set: { status: 'dismissed', closingAutoDismissed: Boolean(task.paymentId), dismissedAt: now, dismissedBy: actorId, updatedBy: actorId },
  });
  task.status = 'dismissed';
  task.closingAutoDismissed = Boolean(task.paymentId);
}

export async function reconcileClosingAdminTasks({
  referralId,
  paymentId,
  newlyClosed = false,
  actorId = 'system',
}: {
  referralId: string;
  paymentId?: string;
  /** Set only by an actual close event, never a date edit or scheduled repair. */
  newlyClosed?: boolean;
  actorId?: string;
}): Promise<void> {
  const referral = await Referral.findById(referralId)
    .select('_id origin createdAt deletedAt sla assignedAgent buySideAgent sellSideAgent clientType lender surveySkips')
    .populate('assignedAgent', 'ahaDesignation')
    .populate('buySideAgent', 'ahaDesignation')
    .populate('sellSideAgent', 'ahaDesignation')
    .populate('lender', '_id')
    .lean<ClosingReferral | null>();
  if (!referral) return;

  const [deals, tasks] = await Promise.all([
    Payment.find({ referralId: referral._id })
      .select('_id status closingDate underContractDate createdAt side propertyAddress agentId usedAssignedAgent agentAttribution usedAfc usedAfcAtClosing expectedAmountCents receivedAmountCents referralFeeBasisPoints')
      .populate('agentId', 'ahaDesignation')
      .sort({ createdAt: 1, _id: 1 })
      .lean<ClosingDeal[]>(),
    AdminTask.find({ referralId: referral._id, ruleKey: { $in: CLOSING_RULE_KEYS } }).lean<AdminTaskLean[]>(),
  ]);
  const now = new Date();

  // Upgrade the identity of existing tasks in place, keeping resolution timestamps,
  // the original due date for completed work, and any manual scheduling intact.
  for (const task of tasks.filter((item) => !item.paymentId)) {
    const deal = legacyDeal(task, deals);
    if (!deal || referral.deletedAt) {
      await dismissTask(task, actorId, now);
      continue;
    }
    const cycleKey = `deal-${deal._id}`;
    const duplicate = tasks.find((other) => other !== task && other.ruleKey === task.ruleKey && other.cycleKey === cycleKey);
    if (duplicate) {
      await dismissTask(task, actorId, now);
      continue;
    }
    try {
      const rule = CLOSING_TASK_RULES.find((item) => item.ruleKey === task.ruleKey);
      const entryMatch = /^entry-(\d+)$/.exec(task.cycleKey);
      const legacyBaseDate = entryMatch ? new Date(Number(entryMatch[1])) : null;
      // Before this change, Edit task wrote directly to dueAt. Preserve dates
      // that differ from the old generated schedule as an explicit override.
      const preserveManualDate = task.status === 'open' && !task.dueAtOverride && task.dueAt &&
        rule && legacyBaseDate && !Number.isNaN(legacyBaseDate.getTime()) &&
        task.dueAt.getTime() !== closingTaskDueAt(rule, null, legacyBaseDate).getTime();
      await AdminTask.updateOne({ _id: task._id, paymentId: null }, {
        $set: { paymentId: deal._id, cycleKey, ...(preserveManualDate ? { dueAtOverride: task.dueAt } : {}) },
      }, { timestamps: false });
      task.paymentId = deal._id;
      task.cycleKey = cycleKey;
    } catch (error) {
      if ((error as { code?: number } | null)?.code !== 11000) throw error;
      // A concurrent reconciliation has already assigned this rule to the deal.
      return;
    }
  }

  const rulesByDeal = new Map(deals.map((deal) => {
    const id = String(deal._id);
    const rules = (usesAhaTemplate(deal, referral) ? AHA_UNDER_CONTRACT_RULES : UNDER_CONTRACT_RULES)
      .filter((rule) => rule.closingOffsetDays !== undefined && isClosingTaskApplicable(rule, deal, referral.origin === 'agent'));
    // Only a new closing can introduce a survey task. Keep it through the payment
    // stages, and apply exactly the same exclusions as the Send surveys dialog.
    const hasSurveyTask = tasks.some((task) => task.ruleKey === SEND_SURVEYS_RULE.ruleKey && String(task.paymentId) === id);
    if (hasSurveyTask || (newlyClosed && paymentId === id)) {
      const [option] = surveyOptions(referral, [deal], []);
      if (option?.deal.outcome === 'closed' && !option.deal.skippedAt) rules.push(SEND_SURVEYS_RULE);
    }
    return [id, rules] as const;
  }));

  for (const task of tasks) {
    if (task.status !== 'open' || !task.paymentId) continue;
    const rules = rulesByDeal.get(String(task.paymentId));
    if (referral.deletedAt || !rules?.some((rule) => rule.ruleKey === task.ruleKey)) {
      await dismissTask(task, actorId, now);
    }
  }

  if (referral.deletedAt) return;
  for (const deal of deals) {
    // Do not manufacture new work for old closed deals on unrelated edits/backfills.
    if (!ACTIVE_DEAL_STATUSES.includes(deal.status) && String(deal._id) !== paymentId &&
      !tasks.some((task) => task.status === 'open' && String(task.paymentId) === String(deal._id))) continue;
    const rules = rulesByDeal.get(String(deal._id)) ?? [];
    for (const rule of rules) {
      const cycleKey = `deal-${deal._id}`;
      const existing = tasks.find((task) => task.ruleKey === rule.ruleKey && task.cycleKey === cycleKey);
      if (existing && existing.status !== 'open' && !existing.closingAutoDismissed) continue;
      if (existing?.status === 'completed') continue;
      // Sending begins when the closing is recorded, even for a backdated close.
      const dueAt = rule === SEND_SURVEYS_RULE
        ? (existing?.status === 'open' && existing.dueAt) || closingTaskDueAt(rule, null, now)
        : closingTaskDueAt(rule, deal.closingDate, contractEntry(deal, referral));
      const description = `${deal.side === 'sell' ? 'Sell' : 'Buy'} side${deal.propertyAddress ? ` · ${deal.propertyAddress}` : ''}`;
      if (existing) {
        if (existing.status === 'dismissed' || existing.dueAt?.getTime() !== dueAt.getTime() || !existing.description) {
          const reopening = existing.status === 'dismissed';
          await AdminTask.updateOne({
            _id: existing._id,
            status: existing.status,
            ...(reopening ? { closingAutoDismissed: true } : {}),
          }, {
            $set: { dueAt, ...(!existing.description ? { description } : {}), updatedBy: actorId, ...(reopening ? { status: 'open' } : {}) },
            ...(reopening ? { $unset: { closingAutoDismissed: '', dismissedAt: '', dismissedBy: '' } } : {}),
          });
        }
        continue;
      }
      try {
        await AdminTask.findOneAndUpdate({ referralId: referral._id, ruleKey: rule.ruleKey, cycleKey }, {
          $setOnInsert: {
            referralId: referral._id, paymentId: deal._id, ruleKey: rule.ruleKey, cycleKey,
            title: rule.title, description, category: rule.category, priority: rule.priority,
            status: 'open', dueAt, createdBy: 'system',
          },
        }, { upsert: true });
      } catch (error) {
        if ((error as { code?: number } | null)?.code !== 11000) throw error;
      }
    }
  }
}

/** Daily repair also upgrades existing deadlines and covers deals inserted by imports. */
export async function reconcileScheduledClosingTasks(): Promise<{ processed: number; failed: number }> {
  const startedAt = Date.now();
  const [activeReferralIds, taskReferralIds] = await Promise.all([
    Payment.distinct('referralId', { status: { $in: ACTIVE_DEAL_STATUSES } }),
    AdminTask.distinct('referralId', { status: 'open', ruleKey: { $in: CLOSING_RULE_KEYS } }),
  ]);
  const referralIds = [...new Set([...activeReferralIds, ...taskReferralIds].map(String))];
  // Oldest first makes bounded hourly runs progress through the existing backlog.
  const pendingReferrals = await Referral.find({
    _id: { $in: referralIds },
    deletedAt: null,
    $or: [
      { closingTasksReconciledAt: null },
      { closingTasksReconciledAt: { $lt: new Date(startedAt - 24 * 60 * 60 * 1000) } },
    ],
  }).select('_id').sort({ closingTasksReconciledAt: 1, _id: 1 }).limit(50).lean<{ _id: Types.ObjectId }[]>();
  const result = { processed: 0, failed: 0 };
  for (const referral of pendingReferrals) {
    if (Date.now() - startedAt >= 45_000) break;
    const referralId = String(referral._id);
    try {
      await reconcileClosingAdminTasks({ referralId });
      await Referral.updateOne({ _id: referral._id }, {
        $set: { closingTasksReconciledAt: new Date() },
      }, { timestamps: false });
      result.processed += 1;
    } catch (error) {
      result.failed += 1;
      console.error('[Admin Tasks] Failed to reconcile scheduled closing tasks:', { referralId, error });
    }
  }
  return result;
}
