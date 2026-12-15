import { format, isValid, parse } from 'date-fns';
import { lookup, lookupByState } from 'zipcodes';
import { z } from 'zod';

import { propertyZip } from '@/lib/routing-preview/deal-identity';
import { pendingDealSchema, routingFactKey, routingFactSchema, type PendingDeal, type RoutingFact } from '@/lib/routing-preview/types';
import { normalizeStateInput } from '@/utils/location';

// Both the image model and the two local table readers produce these same fields.
export const transactions = z.object({
  rows: z.array(z.object({
    side: z.enum(['buy', 'sell']).nullable(),
    buyerAgent: z.string().nullable(),
    listAgent: z.string().nullable(),
    address: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    zip: z.string().nullable(),
    date: z.string().nullable(),
    price: z.number().nullable(),
    loan: z.string().nullable(),
    loanOfficer: z.string().nullable(),
    propertyType: z.string().nullable(),
  }).strict()),
}).strict();
type Row = z.infer<typeof transactions>['rows'][number];

function clean(text: string | null) {
  const value = text?.replace(/\s+/g, ' ').trim() ?? '';
  return /^(?:n[/. ]?a\.?|none|null|unknown|not (?:available|applicable)|[-–—]+)$/i.test(value) ? '' : value;
}

export function transactionAgentName(name: string) {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^([^,]+),\s*([^,]+)$/, '$2 $1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function officerName(value: string | null) {
  const name = clean(value).replace(/[ ,|(-]*\bNMLS\s*#?\d+\)?$/i, '').trim();
  if (!/^[\p{L}’'., -]{3,120}$/u.test(name) || !/\p{L}.*\s+\p{L}/u.test(name)) return '';
  if (/\b(?:lending|lender|mortgage|bank|credit union|LLC|company|financial|financing|inc|cash|loan officer|unavailable|unknown)\b/i.test(name)) return '';
  const parts = transactionAgentName(name).split(' ');
  if (parts[0].length < 2 || parts[parts.length - 1].length < 2) return '';
  return name;
}

function saleDate(raw: string | null) {
  const text = clean(raw).replace(/[.,]\s*/g, ' ').replace(/\s+/g, ' ');
  if (!/\b\d{4}\b/.test(text)) return null;
  for (const pattern of ['yyyy-MM-dd', 'M/d/yyyy', 'M-d-yyyy', 'MMM d yyyy', 'MMMM d yyyy', 'M d yyyy']) {
    const value = parse(text, pattern, new Date(0));
    if (isValid(value)) return format(value, 'yyyy-MM-dd');
  }
  return null;
}

const addressZip = /(?:^|[\s,])(\d{5})(?:\s*[-–]?\s*\d{4})?(?:[,\s]+(?:us|usa|united states))?$/i;
const unit = /\b(apt\.?|apartment|unit)(?:\s+|#|(?=\d))#?\s*[\da-z-]+\b/i;
const cityName = /^[\p{L} .’'-]+$/u;
const afterStreet = /\b(?:st|street|ct|court|ave|avenue|way|cir|circle|rd|road|blvd|boulevard|ln|lane|pl|place|pkwy|parkway|dr|drive|ter|terrace|trl|trail|loop|hwy|highway)\.?\s+(?:(?:apt\.?|unit|#)\s*#?\s*[\w-]+\s+)?([\p{L} .’'-]+)$/iu;

function withUnit(address: string, unitNumber: string) {
  if (!address || !unitNumber || unit.test(address)) return address;
  const unitPart = unit.test(unitNumber) ? unitNumber : 'Unit ' + unitNumber;
  const comma = address.indexOf(',');
  const position = comma === -1 ? address.length : comma;
  return address.slice(0, position) + ' ' + unitPart + address.slice(position);
}

// Validate at import and again after review. A postal city can differ from
// the municipality in the row, so require agreement only on ZIP and state.
export function verifiedDealLocation(row: { address?: string | null; zip: string | null; state?: string | null }) {
  const address = clean(row.address ?? null);
  const normalized = address.replace(addressZip, ' $1').trim();
  const embeddedZip = propertyZip(null, normalized) || (/^\d{5}$/.test(normalized) ? normalized : '');
  const zipCell = clean(row.zip);
  const explicitZip = zipCell.match(/^(\d{5})(?:[-– ]?\d{4})?$/)?.[1];
  if ((zipCell && !explicitZip) || (explicitZip && embeddedZip && explicitZip !== embeddedZip)) return null;
  const zip = explicitZip || embeddedZip || '';
  const postal = zip ? lookup(zip) : undefined;
  if (zip && !postal) return null;
  const withoutZip = (embeddedZip ? address.replace(addressZip, '') : address).replace(/[, ]+$/, '');
  const rawState = clean(row.state ?? null);
  const stateCell = normalizeStateInput(rawState);
  if (rawState && !stateCell) return null;
  // A street-only cell can end in "St", "Ct" or a directional. Treat those
  // as part of the street unless separated from it by a comma or city.
  const suffix = withoutZip.match(/(?:^|[ ,]+)((?:(?:new|north|south|west|rhode|district of) )?[a-z]{2,})$/i);
  const streetEnd = suffix && !suffix[0].includes(',') && /\d/.test(withoutZip)
    && /^(?:st|ct|dr|rd|ln|pl|nw|ne|sw|se)$/i.test(suffix[1])
    && !afterStreet.test(withoutZip.slice(0, suffix.index));
  const embeddedState = suffix && !streetEnd ? normalizeStateInput(suffix[1]) : null;
  const state = stateCell || embeddedState || postal?.state;
  if (stateCell && embeddedState && stateCell !== embeddedState) return null;
  if (state && (postal ? postal.state !== state : !lookupByState(state).length)) return null;
  const beforeState = embeddedState ? withoutZip.slice(0, suffix?.index).trim() : withoutZip;
  return { zip, state, postal, address, beforeState };
}

function location(row: Row) {
  const place = verifiedDealLocation(row);
  if (!place) return null;
  const { zip, state, postal, address, beforeState } = place;
  // Preserve the municipality in the row. For example, 80214's postal city
  // is Denver but a property in that ZIP can be in Lakewood.
  const lastPart = beforeState.split(',').pop()?.trim() ?? '';
  const statedCity = cityName.test(lastPart) ? lastPart : beforeState.match(afterStreet)?.[1]?.trim();
  const city = clean(row.city) || statedCity || (postal && postal.city);
  if (!city || !cityName.test(city)) return null;
  const street = /\d/.test(beforeState) && beforeState.toLowerCase() !== city.toLowerCase() ? address : '';
  const unitLabel = street.match(unit)?.[1];
  const propertyType = clean(row.propertyType) || (unitLabel && (/^apt|apartment/i.test(unitLabel) ? 'Apartment' : 'Unit'));
  return {
    city, zip,
    ...(state ? { state } : {}),
    ...(street ? { address: street } : {}),
    ...(propertyType ? { propertyType } : {}),
  };
}

// The column names supplied by the local readers are lowercase without spaces.
export function transactionFromColumns(get: (...labels: string[]) => string): Row {
  const rawSide = get('side');
  const side = /^(?:buy|buying|buyer)$/i.test(rawSide) ? 'buy' : /^(?:selling|sell|seller|listing|list)$/i.test(rawSide) ? 'sell' : null;
  const amount = get('soldprice', 'saleprice', 'price').replace(/[$,\s]/g, '').match(/^(\d+(?:\.\d+)?)([km]?)$/i);
  const price = amount ? Number(amount[1]) * (/k/i.test(amount[2]) ? 1000 : /m/i.test(amount[2]) ? 1000000 : 1) : null;
  const street = clean(get('address', 'propertyaddress', 'streetaddress', 'street'));
  const unitCell = clean(get('unit', 'apt', 'apartment', 'unitnumber'));
  const address = withUnit(street, unitCell);
  return {
    side, price, address,
    buyerAgent: side === 'buy' ? get('buyeragent', 'buyersagent', 'buyingagent') : null,
    listAgent: side === 'sell' ? get('listagent', 'listingagent', 'selleragent') : null,
    date: get('date', 'closedate', 'closingdate', 'solddate', 'transactiondate'),
    city: get('city', 'propertycity'), state: get('state', 'propertystate'),
    zip: get('zip', 'zipcode', 'postalcode', 'propertyzip'),
    loan: get('type', 'loantype', 'financing', 'financingtype'),
    loanOfficer: get('loanofficer', 'loanofficername'),
    propertyType: get('propertytype', 'propertyclass', 'hometype'),
  };
}

export type TransactionMismatch = { nameKey: string; count: number; side: 'buy' | 'sell' | 'both' };

export function transactionDraft(raw: unknown, selectedName: string, source: 'admin' | 'screenshot') {
  const { rows } = transactions.parse(raw);
  const selected = transactionAgentName(selectedName);
  const facts: RoutingFact[] = [];
  const pendingDeals: PendingDeal[] = [];
  const agentWarnings: Record<string, string> = {};
  const otherNames = new Set<string>();
  let different = 0;
  let unreadable = 0;
  for (const row of rows) {
    const name = clean(row.side === 'buy' ? row.buyerAgent : row.side === 'sell' ? row.listAgent : null);
    const key = transactionAgentName(name);
    const uncertain = !key.includes(' ') || !selected.includes(' ');
    const checkAgent = uncertain || key !== selected;
    if (checkAgent) {
      if (uncertain) unreadable++;
      else {
        different++;
        otherNames.add(key);
      }
      if (source !== 'screenshot') continue;
    }
    const place = location(row);
    const loan = clean(row.loan);
    if (!place || (loan && !/^[\p{L} .\d/()-]+$/u.test(loan))) continue;
    const loanOfficer = officerName(row.loanOfficer);
    const candidate = {
      source, kind: 'deal', side: row.side, ...place, date: saleDate(row.date), price: row.price, loan,
      ...(loanOfficer ? { loanOfficer } : {}),
    };
    if (!row.side) {
      const pending = pendingDealSchema.safeParse(candidate);
      if (pending.success) pendingDeals.push(pending.data);
      continue;
    }
    const parsed = routingFactSchema.safeParse(candidate);
    if (!parsed.success) continue;
    facts.push(parsed.data);
    if (checkAgent) {
      // The OCR name is for admin review only. Never copy it into an approved fact.
      const role = row.side === 'buy' ? 'buyer’s agent' : 'listing agent';
      agentWarnings[routingFactKey(parsed.data)] = /^[\p{L}\p{M} .’',-]{1,120}$/u.test(name)
        ? 'Screenshot lists ' + name + ' as the ' + role + '.'
        : 'Referrio couldn’t read the ' + role + ' name.';
    }
  }
  const warnings: string[] = [];
  const skipped = source === 'screenshot' ? 0 : different + unreadable;
  if (skipped) {
    const reasons = [
      different && `${different} ${different === 1 ? 'lists' : 'list'} a different agent on the indicated side.`,
      unreadable && `The agent name or side was unclear on ${unreadable}.`,
    ].filter(Boolean);
    warnings.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'}. ${reasons.join(' ')}`);
  }
  const incomplete = rows.length - skipped - facts.length - pendingDeals.length;
  if (incomplete) warnings.push(`Skipped ${incomplete} ${incomplete === 1 ? 'row' : 'rows'} with unclear transaction details.`);
  if (!rows.length) warnings.push('No transactions were visible. Include the column headers, agent names and sides.');
  // A unique roster match may offer another profile, never redirect the import.
  const mismatch: TransactionMismatch | undefined = different === rows.length && otherNames.size === 1
    ? { nameKey: [...otherNames][0], count: different,
        side: rows.every(row => row.side === rows[0].side) ? rows[0].side! : 'both' }
    : undefined;
  return { facts, warnings, mismatch, agentWarnings, pendingDeals };
}
