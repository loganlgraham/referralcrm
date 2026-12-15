import { normalizeDealPropertyZipInput } from '@/utils/deal-property-zip';

export type DealIdentity = {
  side: 'buy' | 'sell';
  date: string;
  zip: string;
  city: string;
  price: number | null;
  address?: string;
};

// A five-digit house or unit number is not evidence of the property's ZIP.
const zipSuffix = /[\s,]+(\d{5})(?:\s*[-–]\s*\d{4})?(?:[\s,]+(?:us|usa|united states))?$/i;
const numberLabel = /(?:#|\b(?:apt|apartment|unit|ste|suite|lot|box|hwy|highway|route|county road)\.?)\s*$/i;

export function propertyZip(zip?: string | null, address?: string | null): string {
  const explicit = normalizeDealPropertyZipInput(zip);
  if (explicit.ok && explicit.zip) return explicit.zip;
  const text = address?.trim() ?? '';
  const match = zipSuffix.exec(text);
  if (!match || numberLabel.test(text.slice(0, match.index))) return '';
  return match[1];
}

const abbreviations = new Map(Object.entries({
  north: 'n', south: 's', east: 'e', west: 'w',
  northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw',
  avenue: 'ave', boulevard: 'blvd', circle: 'cir', court: 'ct', drive: 'dr',
  highway: 'hwy', lane: 'ln', parkway: 'pkwy', place: 'pl', road: 'rd',
  square: 'sq', street: 'st', terrace: 'ter', trail: 'trl', point: 'pt',
}));

function words(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[.'’]/g, '').replace(/[^a-z0-9/-]+/g, ' ').trim();
}

const unitLabel = /(?:\b(?:apt|apartment|unit|ste|suite)\.?(?:\s+|(?=[#\d]))#?|#)\s*([a-z0-9-]+)\b/i;

function property(deal: DealIdentity) {
  const city = words(deal.city);
  const address = deal.address?.trim() ?? '';
  const embeddedZip = propertyZip(null, address);
  const zip = propertyZip(deal.zip) || embeddedZip;
  const local = embeddedZip ? address.replace(zipSuffix, '') : address;
  // Extract the unit before splitting off the city. "St, Apt 3" and "St #3" agree.
  const unit = local.match(unitLabel)?.[1].toLowerCase() ?? '';
  const line = words(local.replace(unitLabel, ' ').split(/[,\n]/)[0]);
  // Don't strip the road name from e.g. "123 Parker Rd" in Parker.
  const withoutState = line.replace(/ (?!(?:rd|st|dr|ct|ln|pl|pt|sq)$)(?:[a-z]{2}|colorado)$/, '');
  const withCity = [line, withoutState].find(part => city && (part === city || part.endsWith(' ' + city)));
  const name = withCity === undefined ? line : withCity.slice(0, -city.length).trim();
  const normalized = name.replace(/\b(north|south) (east|west)\b/g, '$1$2')
    .split(' ').map(word => abbreviations.get(word) ?? word).join(' ');
  return { street: normalized, unit, zip, city, conflict: !!embeddedZip && embeddedZip !== zip };
}

// A displayed "$450k" can describe $449,800. Two different precise prices
// don't become equivalent just because they round to the same thousand.
function comparablePrice(a: number | null, b: number | null) {
  if (!a || !b || a <= 0 || b <= 0) return false;
  return a === b || a === Math.round(b / 1000) * 1000 || b === Math.round(a / 1000) * 1000;
}

/** Compare one agent's transactions. Dates are operational closing days and prices are dollars. */
export function sameClosing(a: DealIdentity, b: DealIdentity): boolean {
  if (!a.date || a.date !== b.date || a.side !== b.side) return false;
  const left = property(a);
  const right = property(b);
  if (left.conflict || right.conflict) return false;
  if (left.zip && right.zip && left.zip !== right.zip) return false;
  if (left.unit && right.unit && left.unit !== right.unit) return false;
  const sameZip = Boolean(left.zip && left.zip === right.zip);
  // ZIPs can cross city boundaries. Without a shared ZIP, avoid matching
  // identical street names in different towns.
  if (!sameZip && left.city && right.city && left.city !== right.city) return false;
  if (left.street && right.street) {
    if (left.street !== right.street) return false;
    // A numbered address and matching unit outweigh a revised contract price.
    if (left.unit === right.unit && /^\d\S* .+/.test(left.street)) return true;
  }
  if (sameZip) return comparablePrice(a.price, b.price);
  // Preserve idempotence for repeat uploads containing only city and exact price.
  return !left.zip && !right.zip && !left.street && !right.street && !left.unit && !right.unit
    && !!left.city && left.city === right.city && !!a.price && a.price > 0 && a.price === b.price;
}
