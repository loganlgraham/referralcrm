/**
 * Canonical dashboard math helpers.
 *
 * Several dashboards (Main, MC, Agent, AGIT, Admin) independently re-implement
 * close-rate, attach-rate, and percentage calculations. This module exports the
 * reference implementations so metric definitions don't drift between tabs.
 */

import { closingDateInputToIso, operationalClosingDay } from '@/lib/closing-day';

/**
 * Compute a simple cohort close rate as a percentage.
 *
 * @param closedCount - Number of deals closed attributable to the cohort.
 * @param cohortSize  - Number of referrals in the cohort denominator.
 * @returns Percentage in [0, 100]. Returns 0 when the cohort is empty.
 */
export function computeCohortCloseRate(closedCount: number, cohortSize: number): number {
  if (!Number.isFinite(closedCount) || !Number.isFinite(cohortSize)) return 0;
  if (cohortSize <= 0) return 0;
  if (closedCount <= 0) return 0;
  return (closedCount / cohortSize) * 100;
}

/**
 * Safe percentage helper. Returns 0 when denominator is 0 (not NaN).
 */
export function safePercent(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return 0;
  if (denominator <= 0) return 0;
  return (numerator / denominator) * 100;
}

export interface AttachRateSummary {
  eligibleDeals: number;
  attachedDeals: number;
  outsideDeals: number;
  missingInformationDeals: number;
  rate: number | null;
}

/** Unknown selections are not evidence that a closed deal used someone outside the network. */
export function summarizeAttachRate(values: readonly (boolean | null | undefined)[]): AttachRateSummary {
  const attachedDeals = values.filter((value) => value === true).length;
  const outsideDeals = values.filter((value) => value === false).length;
  const knownDeals = attachedDeals + outsideDeals;
  return {
    eligibleDeals: values.length,
    attachedDeals,
    outsideDeals,
    missingInformationDeals: values.length - knownDeals,
    rate: knownDeals > 0 ? (attachedDeals / knownDeals) * 100 : null
  };
}

/**
 * Clamp a percentage-like value to [0, 100].
 */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

/**
 * Statuses excluded from the main dashboard "Total Future Closings" count
 * (closed, payment sent, payment received = paid, terminated). Uses full
 * payment set for the network, not the dashboard timeframe.
 */
export const FUTURE_CLOSINGS_MAIN_EXCLUDED_STATUSES = new Set<string>([
  'closed',
  'payment_sent',
  'paid',
  'terminated',
  'payment_received'
]);

export function isTotalFutureClosingStatus(status: string): boolean {
  return !FUTURE_CLOSINGS_MAIN_EXCLUDED_STATUSES.has(status);
}

/**
 * "Closings this month" / "next month" sub-counts: any non-terminated deal
 * with closingDate in the given calendar month range (inclusive).
 */
export function isClosingInNonTerminatedMonth(
  status: string,
  closingDate: Date | string | null | undefined,
  monthStart: Date,
  monthEnd: Date
): boolean {
  if (status === 'terminated') return false;
  if (!closingDate) return false;
  const d = closingDate instanceof Date ? closingDate : new Date(closingDate);
  if (Number.isNaN(d.getTime())) return false;
  return d >= monthStart && d <= monthEnd;
}

export interface DealClosingDateInput {
  closingDate?: Date | string | null;
  lastClosedAt?: Date | string | null;
  status?: string | null;
  paidDate?: Date | string | null;
  invoiceDate?: Date | string | null;
  updatedAt?: Date | string | null;
}

/**
 * The recorded closing day, normalized to Mountain midnight. Preserve date-only
 * imports. Payment, invoice and edit timestamps cannot establish a closing date;
 * a referral's last close can belong to a different buy/sell deal.
 */
export function resolveDealClosingDate(input: DealClosingDateInput): Date | null {
  const day = operationalClosingDay(input.closingDate);
  return day ? new Date(closingDateInputToIso(day)) : null;
}

/**
 * True when the deal's closing date falls in [start, end]. Missing bounds are
 * open. A deal paid inside the window still stays out when it closed earlier.
 */
export function isDealClosedInWindow(
  input: DealClosingDateInput,
  start?: Date | null,
  end?: Date | null
): boolean {
  const closingDate = resolveDealClosingDate(input);
  if (!closingDate) return false;
  if (start && closingDate < start) return false;
  if (end && closingDate > end) return false;
  return true;
}
