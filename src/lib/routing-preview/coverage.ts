import { propertyZip } from './deal-identity';
import type { RoutingFact } from './types';

// Only the local AHA city list crosses the admin API. Keep the national ZIP
// database off the client, and always derive coverage again on the server.
export type RoutingCityIndex = Record<string, string[]>;
export type RoutingArea = { label: string; zipCodes: string[] };

// Ignore spelling differences like "LaSalle" / "La Salle", but never turn
// an unrecognized place into its first word (e.g. Orchard Valley -> Orchard).
export function placeKey(value: string): string {
  return value.trim().replace(/(?:,\s*|\s+)(?:CO|Colorado)$/i, '').toLowerCase().replace(/[\s.-]+/g, '');
}

const placeNames = new WeakMap<RoutingCityIndex, Map<string, string>>();

export function listedArea(value: string, index: RoutingCityIndex): RoutingArea | null {
  let cities = placeNames.get(index);
  if (!cities) {
    cities = new Map(Object.keys(index).map(city => [placeKey(city), city]));
    placeNames.set(index, cities);
  }
  const detail = value.trim();
  const zip = detail.match(/(?:^|[ ,]+)(\d{5})(?:-\d{4})?$/);
  const location = zip ? detail.slice(0, zip.index).trim() : detail;
  const city = !location && zip
    ? Object.keys(index).find(name => index[name].includes(zip[1]))
    : cities.get(placeKey(location));
  if (!city || !index[city].length || (zip && !index[city].includes(zip[1]))) return null;
  return { label: city + ', CO', zipCodes: zip ? [zip[1]] : index[city] };
}

const excluded = /\b(?:not|no|never|except|outside|avoid|exclude|excluding|won['’]t|don['’]t|limited|uncomfortable|based in|live in|moving from|office at)\b/i;
const marketContext = /(?:\b(?:in|to|through|across|around|near|cover|serve|serving|covering|including|and|or|also|plus|areas?|markets?|zip codes?)|[,;:/&])\s*$/i;

export function routingCoverage(facts: readonly RoutingFact[], index: RoutingCityIndex = {}): RoutingArea[] {
  const areas = new Map<string, Set<string>>();
  const zipToCity = new Map<string, string>();
  const cityNames = new Map<string, string>();
  if (facts.some(fact => fact.kind !== 'coverage')) {
    for (const [city, zips] of Object.entries(index)) {
      cityNames.set(city.toLowerCase(), city);
      for (const zip of zips) if (!zipToCity.has(zip)) zipToCity.set(zip, city);
    }
  }
  function add(label: string, zip: string) {
    if (!/^\d{5}$/.test(zip)) return;
    const values = areas.get(label) ?? new Set<string>();
    values.add(zip);
    areas.set(label, values);
  }

  for (const fact of facts) {
    if (fact.kind === 'coverage') {
      const area = listedArea(fact.detail, index);
      if (area) for (const zip of area.zipCodes) add(area.label, zip);
      continue;
    }
    if (fact.kind === 'deal') {
      const zip = propertyZip(fact.zip, fact.address);
      const city = fact.city.trim();
      const state = fact.state || (zip && zipToCity.has(zip) ? 'CO' : '');
      if (zip) {
        // A property in one ZIP never implies every ZIP in its city.
        add(state ? city + ', ' + state : city, zip);
      } else if (!state || state === 'CO') {
        const known = cityNames.get(city.toLowerCase());
        if (known) for (const code of index[known]) add(known + ', CO', code);
      }
      continue;
    }
    if (fact.kind !== 'strength') continue;
    for (const clause of fact.detail.split(/[.!?;\n]|\bbut\b/i)) {
      if (excluded.test(clause)) continue;
      const words = [...clause.matchAll(/[a-z]+|\d{5}(?:-\d{4})?/gi)];
      const explicit = new Set<string>();
      for (const word of words) {
        const zip = word[0].slice(0, 5);
        const postalCity = zipToCity.get(zip);
        const before = clause.slice(0, word.index);
        const after = clause.slice(word.index! + word[0].length);
        if (!postalCity || /(?:\d$|\$\s*$|\b(?:price|loan|file|mls|budget)\s*[:#]?\s*$)/i.test(before)
          || /^(?:\d|\s*(?:dollars|k\b|st\b|street\b))/i.test(after)) continue;
        // Preserve a named municipality even when the postal city differs.
        const priorWords = before.toLowerCase().replace(/(?:\b(?:co|colorado))?[,\s]*$/i, '').trim().replace(/,$/, '').split(/\s+/);
        let city = postalCity;
        for (let n = Math.min(4, priorWords.length); n > 0; n--) {
          const named = cityNames.get(priorWords.slice(-n).join(' '));
          if (named) { city = named; break; }
        }
        explicit.add(city);
        add(city + ', CO', zip);
      }
      for (let i = 0; i < words.length; i++) {
        const before = clause.slice(0, words[i].index).trim();
        if (before && !marketContext.test(before)) continue;
        for (let count = Math.min(4, words.length - i); count > 0; count--) {
          const name = words.slice(i, i + count).map(w => w[0]).join(' ').toLowerCase();
          const city = cityNames.get(name);
          if (!city) continue;
          const last = words[i + count - 1];
          const after = clause.slice(last.index! + last[0].length);
          if (/^\s+(?:street|road|dr|ln|st|ave|county|way|lane|boulevard|blvd|drive|rd|ct|parkway|pkwy|cir)\b/i.test(after)) break;
          if (/^,\s*[A-Z]{2}\b/.test(after) && !/^,\s*CO\b/.test(after)) break;
          if (!explicit.has(city)) for (const zip of index[city]) add(city + ', CO', zip);
          i += count - 1;
          break;
        }
      }
    }
  }
  return Array.from(areas, ([label, values]) => ({ label, zipCodes: [...values].sort() }));
}
