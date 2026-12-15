import { lookup } from 'zipcodes';
import { routingCityIndex } from './city-index';
import { placeKey } from './coverage';
import { AGENT_LANGUAGE_OPTIONS } from '@/constants/agent-options';

interface IntakeNote {
  authorRole?: string;
  authorName?: string;
  hiddenFromAgent?: boolean;
  hiddenFromMc?: boolean;
  content?: string;
}

// Only use the original import. Never fall back to a manual note, hidden content,
// initialNotes (which may contain MC and contact details), or later correspondence.
export function importedMcNote(notes: readonly IntakeNote[], original?: string): string {
  const note = notes.find(row => row.authorRole === 'system' && row.authorName === 'Inbound Email Import');
  if (!note || note.hiddenFromAgent || note.hiddenFromMc) return '';
  return (original?.trim() || note.content || '')
    .split(/^Cobwr(?:First|Last|Email|Phone):/im)[0]
    .replace(/^Intake received with missing information:[^\n]*/i, '')
    .replace(/^Verify the supplied loan number\. Another referral already uses it\./i, '')
    .replace(/\b\S+@\S+\.\S+/g, '[email]')
    .replace(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/g, '[phone]')
    .replace(/\b\d{8,}\b/g, '[number]')
    .trim().slice(0, 4000);
}

// A closed vocabulary keeps names, demographics, lender choice and instructions
// in notes out of the decision. Never send the MC note to an external service.
const topics: [string, RegExp][] = [
  ['First-time buyer', /\b(?:first[- ]time (?:home ?)?buyers?|fthb|buying (?:their|a) first home)\b/i],
  ['Septic', /\bseptic\b/i],
  ['Well water', /\b(?:(?:private|water|a|on a|experience with) wells?|wells? (?:water|systems?|inspections?|and septic)|septic(?: tanks?| systems?)? (?:and|&) wells?)\b/i],
  ['Land', /\b(?:land|vacant lots?|buildable lots?)\b/i],
  ['Rural property', /\b(?:rural|acreage|farm|ranch(?![- ](?:style|home|house|floor plan))|\d+ acres?)\b/i],
  ['Custom home', /\bcustom[- ](?:built|homes?|propert(?:y|ies))\b/i],
  ['New construction', /\b(?:new construction|new builds?|newly built)\b/i],
  ['Condo', /\bcondo(?:minium)?s?\b/i],
  ['Townhome', /\btown(?:homes?|houses?)\b/i],
  ['Manufactured home', /\b(?:manufactured|modular|mobile) homes?\b/i],
  ['Investment', /\b(?:investors?|investment|rental propert(?:y|ies))\b/i],
  ['Multifamily', /\b(?:multifamily|multi[ -]family|duplex|triplex|fourplex)\b/i],
  ['Relocation', /\b(?:relocat(?:e|ing|ion)|moving (?:here|from|to))\b/i],
  ['Down payment assistance', /\b(?:dpa|down[ -]?payment assistance)\b/i],
  ['Mountain property', /\bmountain (?:homes?|propert(?:y|ies))\b/i],
  ['Renovation', /\b(?:renovation|fixer[ -]upper|rehab)\b/i],
];
const loans: [string, RegExp][] = [
  ['FHA', /\bfha\b/i], ['VA', /\bva\b/i], ['USDA', /\busda\b/i],
  ['Conventional', /\bconventional\b/i], ['Jumbo', /\bjumbo\b/i],
];

function mentioned(text: string, term: RegExp) {
  return text.split(/[.!?;\n]|,\s*(?=(?:interested|wants?|needs?|looking|seeking)\b)|\b(?:but|however|instead)\b/i).some(clause => {
    const index = clause.search(term);
    if (index < 0) return false;
    const prefix = clause.slice(0, index);
    return !/\b(?:not|no|never|without|avoid|avoiding|exclude|isn['’]t|won['’]t|don['’]t|doesn['’]t|rather than)\b/i.test(prefix)
      && !/^.{0,24}\b(?:is out|ruled out|isn['’]t wanted|not wanted)\b/i.test(clause.slice(index));
  });
}

export function topicsIn(text: string, includeNegated = false): string[] {
  // A Highlands Ranch search is geography, not a request for rural property.
  const clean = text.replace(/\b(?:wells fargo|highlands ranch)\b/gi, '')
    .replace(/\b(from|to|in|near) VA\b(?! (?:loans?|financing|mortgage))/gi, '$1 Virginia');
  return [...topics, ...loans].filter(([, term]) => includeNegated ? term.test(clean) : mentioned(clean, term)).map(([name]) => name);
}

// Only use a communication preference the client requested. A name or a
// description of the client is not evidence that they want a particular language.
export function languageTopics(text: string, source: 'client' | 'profile') {
  return AGENT_LANGUAGE_OPTIONS.filter(language => {
    const phrase = source === 'client'
      ? '(?:(?:requests?|requested|wants?|needs?|prefers?|would like) (?:an? )?' + language + '(?:[- ]speaking)?|(?:communicate|speak|text|call|email) in ' + language + ')'
      : '(?:(?:fluent in |speaks? |bilingual in )?' + language + ')';
    return mentioned(text, new RegExp('\\b' + phrase + '\\b', 'i'));
  });
}

const coloradoCities = new Map(Object.keys(routingCityIndex).map(city => [placeKey(city), city]));

function requestedCities(note: string) {
  const found = new Set<string>();
  for (const clause of note.split(/[.!?;\n]/)) {
    if (/\b(?:not|avoid|never|no|outside)\b/i.test(clause)) continue;
    const match = clause.match(/\b(?:looking in|searching in|buy in|homes? in|interested in|search area:?)\s+([a-z ]+)/i);
    if (!match) continue;
    const words = match[1].toLowerCase().trim().split(/\s+/).slice(0, 4);
    while (words.length) {
      const city = coloradoCities.get(placeKey(words.join(' ')));
      if (city) {
        found.add(city);
        break;
      }
      words.pop();
    }
  }
  return [...found];
}

export type ReferralNeeds = {
  mc?: { id: string; name: string };
  side: 'buy' | 'sell';
  price: number | null;
  zips: string[];
  cities: string[];
  loan: string | null;
  noteTopics: string[];
  noteCities: string[];
};

export function referralNeeds(input: {
  side: 'buy' | 'sell';
  price: number | null;
  zips: string[];
  loanType: string;
  note: string;
}): ReferralNeeds {
  const zips = Array.from(new Set(input.zips.filter(zip => /^\d{5}$/.test(zip))));
  const noteCities = requestedCities(input.note);
  const cities = Array.from(new Set([...zips.flatMap(zip => lookup(zip)?.city ?? []), ...noteCities]));
  const structuredLoan = loans.find(([, term]) => term.test(input.loanType))?.[0] ?? null;
  const noteTopics = topicsIn(input.note).filter(topic =>
    !loans.some(([loan]) => topic === loan) || structuredLoan === null || structuredLoan === topic);
  const noteLoans = noteTopics.filter(topic => loans.some(([loan]) => loan === topic));
  return {
    side: input.side, price: input.price, cities, zips, noteCities,
    noteTopics: [...noteTopics, ...languageTopics(input.note, 'client')],
    loan: structuredLoan ?? (noteLoans.length === 1 ? noteLoans[0] : null),
  };
}
