import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';

import { operationalClosingDay } from '@/lib/closing-day';
import type { TaskRuleDefinition } from '@/lib/server/admin-task-rules';

const TIME_ZONE = 'America/Denver';

/** Calendar arithmetic in UTC avoids the execution host's timezone and DST shifts. */
export function closingTaskDueAt(
  rule: TaskRuleDefinition,
  closingDate: Date | string | null | undefined,
  contractEntry: Date
): Date {
  const closingDay = operationalClosingDay(closingDate);
  const day = closingDay ?? formatInTimeZone(contractEntry, TIME_ZONE, 'yyyy-MM-dd');
  const offset = closingDay ? (rule.closingOffsetDays ?? rule.dueOffsetDays) : rule.dueOffsetDays;
  const shifted = new Date(`${day}T12:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return zonedTimeToUtc(`${shifted.toISOString().slice(0, 10)}T08:00:00`, TIME_ZONE);
}

export function isClosingTaskApplicable(
  rule: TaskRuleDefinition,
  deal: {
    status: string;
    usedAssignedAgent?: boolean | null;
    agentAttribution?: string | null;
    expectedAmountCents?: number | null;
    receivedAmountCents?: number | null;
    referralFeeBasisPoints?: number | null;
  },
  agentOrigin: boolean
): boolean {
  if (deal.usedAssignedAgent === false || deal.agentAttribution === 'OUTSIDE_AGENT') return false;
  const active = ['under_contract', 'past_inspection', 'past_appraisal', 'clear_to_close'].includes(deal.status);
  const closed = ['closed', 'payment_sent', 'paid'].includes(deal.status);
  if (!active && !closed) return false;
  if (rule.closingPhase === 'before') return active;
  if (rule.closingPhase === 'fee') {
    return !agentOrigin && deal.referralFeeBasisPoints !== 0 &&
      (deal.expectedAmountCents ?? 0) > (deal.receivedAmountCents ?? 0);
  }
  return true;
}
