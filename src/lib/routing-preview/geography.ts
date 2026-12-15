import { subYears } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { lookup } from 'zipcodes';

import { propertyZip, sameClosing, type DealIdentity } from './deal-identity';
import { GEOGRAPHY_POINTS } from './scoring';
import type { RoutingFact } from './types';

export type RecordedClosing = DealIdentity & { currentReferral: boolean };
type Uploaded = Extract<RoutingFact, { kind: 'deal' }>;
export type Closing = DealIdentity & {
  source: 'referrio' | Uploaded['source'];
  loan?: string;
  mcId?: string | null;
  propertyType?: string;
  duplicates: number;
  possibleRepeat?: boolean;
  currentReferral?: boolean;
};
export type Geography = { points: number; reason: string; sources: string };

export function closingWindow(now: Date) {
  const through = formatInTimeZone(now, 'America/Denver', 'yyyy-MM-dd');
  const from = subYears(new Date(through + 'T12:00:00Z'), 2).toISOString().slice(0, 10);
  return { from, through };
}

/** Reconcile again at preview time: an approved upload can predate the CRM closing.
 * Use one private working copy per sale for geography, comparisons and MC context. */
export function uniqueClosings(
  records: RecordedClosing[], uploads: Uploaded[], side: 'buy' | 'sell', now: Date,
): Closing[] {
  const { from, through } = closingWindow(now);
  const byDay = new Map<string, Closing[]>();
  function add(row: Closing) {
    if (row.side !== side || row.date < from || row.date > through) return;
    const day = byDay.get(row.date) ?? [];
    const matches = day.filter(other => sameClosing(other, row));
    if (!matches.length) {
      day.push(row);
      byDay.set(row.date, day);
      return;
    }
    const existing = matches[0];
    existing.duplicates++;
    if (row.currentReferral) existing.currentReferral = true;
    // A sparse screenshot might match two distinct units. Never guess which
    // one to enrich with its loan officer or financing details.
    if (matches.length > 1) return;
    existing.zip ||= row.zip;
    existing.address ||= row.address;
    existing.city ||= row.city;
    existing.price ??= row.price;
    existing.loan ||= row.loan;
    existing.propertyType ||= row.propertyType;
    if (existing.mcId === undefined) existing.mcId = row.mcId;
  }
  // Prefer specific properties to sparse rows, and Referrio over uploaded values.
  const detailedFirst = (a: DealIdentity, b: DealIdentity) => Number(!!b.address) - Number(!!a.address);
  for (const row of [...records].sort(detailedFirst)) add({ ...row, source: 'referrio', duplicates: 0 });
  for (const row of [...uploads].sort(detailedFirst)) {
    add({ ...row, zip: propertyZip(row.zip, row.address), duplicates: 0 });
  }
  // Resolve strong matches first. If a CRM row has no price and one source
  // lacks a street, the same agent/day/side/ZIP alone cannot prove a separate
  // sale. Withhold one extra count without transferring unverified details.
  const sales = [...byDay.values()].flatMap(day => day.filter(row => {
    if (row.source === 'referrio' || !row.zip) return true;
    const sparse = day.find(other => other.source === 'referrio' && other.price === null &&
      other.zip === row.zip && (!row.address || !other.address) && !other.possibleRepeat);
    if (!sparse) return true;
    sparse.possibleRepeat = true;
    return false;
  }));
  return sales.filter(deal => !deal.currentReferral)
    .sort((a, b) => b.date.localeCompare(a.date));
}

// The ZIP package's radius helper rounds to whole miles and scans the entire
// national directory. Check just the two centers against the unrounded limit.
function withinTenMiles(a: string, b: string) {
  const from = lookup(a);
  const to = lookup(b);
  if (!from || !to) return false;
  const radians = Math.PI / 180;
  const lat = (to.latitude - from.latitude) * radians;
  const lon = (to.longitude - from.longitude) * radians;
  const haversine = Math.sin(lat / 2) ** 2
    + Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians) * Math.sin(lon / 2) ** 2;
  return haversine <= Math.sin(10 / (2 * 3958.8)) ** 2;
}

/** Keep one strongest ZIP. Three different target ZIPs with one closing each
 * are not three closings in a single ZIP. Rows are ordered newest first. */
export function geographicFit(deals: Closing[], targets: string[], coverage: string): Geography | undefined {
  let best: { zip: string; sales: Closing[]; points: number } | undefined;
  for (const zip of targets) {
    const exact = deals.filter(deal => deal.zip === zip);
    const sales = exact.length ? exact : deals.filter(deal => deal.zip && withinTenMiles(zip, deal.zip));
    if (!sales.length) continue;
    const points = exact.length >= 3 ? GEOGRAPHY_POINTS.threeOrMore
      : exact.length ? GEOGRAPHY_POINTS.oneOrTwo : GEOGRAPHY_POINTS.nearby;
    if (!best || points > best.points || (points === best.points && sales[0].date > best.sales[0].date)) {
      best = { zip, sales, points };
    }
  }
  if (!best) return coverage ? { points: GEOGRAPHY_POINTS.coverage, reason: 'Covers ' + coverage, sources: '' } : undefined;
  const { zip, sales, points } = best;
  const native = sales.filter(row => row.source === 'referrio').length;
  const screenshots = sales.filter(row => row.source === 'screenshot').length;
  const otherEntries = sales.length - native - screenshots;
  const duplicates = sales.reduce((count, row) => count + row.duplicates, 0);
  const possible = sales.filter(row => row.possibleRepeat).length;
  const role = sales[0].side === 'buy' ? 'buyer' : 'seller';
  const count = sales.length + ' ' + role + (sales.length === 1 ? ' closing' : ' closings');
  return {
    points,
    reason: count + (points === GEOGRAPHY_POINTS.nearby ? ' within 10 miles of ' : ' in ') + zip,
    sources: [
      native && native + ' from Referrio',
      screenshots && screenshots + ' from screenshots',
      otherEntries && otherEntries + ' from admin entries',
      duplicates && duplicates + (duplicates === 1 ? ' duplicate excluded' : ' duplicates excluded'),
      possible && possible + (possible === 1 ? ' possible repeat excluded' : ' possible repeats excluded'),
      'Latest ' + formatInTimeZone(new Date(sales[0].date), 'UTC', 'MMM yyyy'),
    ].filter(Boolean).join(' · '),
  };
}
