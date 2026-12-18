import { operationalClosingDay } from '@/lib/closing-day';

type DealDates = {
  status?: string | null;
  underContractDate?: Date | string | null;
  closingDate?: Date | string | null;
};

const closedStatuses = new Set(['closed', 'payment_sent', 'paid']);

// Both inputs are calendar dates. A daylight saving change must not add or remove an hour.
export function datedClosing(deal: DealDates) {
  if (!deal.status || !closedStatuses.has(deal.status)) return null;
  const start = operationalClosingDay(deal.underContractDate);
  const end = operationalClosingDay(deal.closingDate);
  if (!start || !end) return null;
  const days = start <= end ? (Date.parse(end) - Date.parse(start)) / 86_400_000 : null;
  return { end, days, minutes: days === null ? null : days * 1440 };
}

type Closing = NonNullable<ReturnType<typeof datedClosing>>;

// Referral-level averages use one observation per referral, just like the detail view.
// Keep both dates on the same completed deal, even if another contract started earlier.
export function firstDatedClosing(deals: DealDates[]): Closing | null {
  return deals.reduce<Closing | null>((first, deal) => {
    const current = datedClosing(deal);
    return current && (!first || current.end < first.end) ? current : first;
  }, null);
}

export function firstClosingByReferral(
  payments: (DealDates & { referral: { _id: { toString(): string } } })[]
) {
  const result = new Map<string, Closing>();
  for (const payment of payments) {
    const closing = datedClosing(payment);
    if (!closing) continue;
    const id = payment.referral._id.toString();
    const first = result.get(id);
    if (!first || closing.end < first.end) result.set(id, closing);
  }
  return result;
}
