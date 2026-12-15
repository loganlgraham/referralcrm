import { listedArea } from '@/lib/routing-preview/coverage';
import { routingCityIndex } from '@/lib/routing-preview/city-index';
import { routingFactKey, type RoutingFact } from '@/lib/routing-preview/types';

const bullet = /^(?:[-*+•▪‣–—]|\d{1,3}[.)])\s+/u;
const heading = /^#{1,6}\s+/;
const excludes = /\b(?:do not|don['’]t|not|no|never|avoid|excluding|exclude|won['’]t|limited|except|uncomfortable|outside|cannot|can['’]t|based in|live in|office|travel origin)\b/i;
const areaSection = /\b(?:cities|towns|locations|zip codes?|areas?|coverage|markets?|county|plains|colorado|cover|serve)\b/i;
const intro = /^(?:(?:here|these) are (?:the |my )?)?(?:cities|towns|zip codes?|locations|areas|markets|service areas|coverage)(?: (?:that )?i (?:feel (?:confident|comfortable) )?(?:cover(?:ing)?|serve|work in))?[.:!]?(?:\s+thanks[.!]?)?$/i;
const placeShape = /^(?:[\p{L}.’'-]+(?:[ ]+[\p{L}.’'-]+){0,4}(?:,? (?:CO|Colorado))?(?:[ ,]+\d{5})?|\d{5}(?:-\d{4})?)$/iu;
const otherDetail = /\b(?:buyers?|sellers?|septic|wells?|land|condos?|construction|FHA|USDA|VA|fluent|speak|relocation|investment|townhomes?|rural|homes?|experience|assistance|properties)\b/i;

function cleanLine(line: string) {
  return line.replace(/\\([#*+\-])/g, '$1').replace(/\\+\s*$/, '').trim();
}

// Extract explicit places before free-form analysis. This prevents a long list
// being summarized or truncated, and keeps headings out of saved experience.
export function splitCoverageList(text: string, source: 'bio' | 'admin') {
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const rows = lines.flatMap(line => {
    const item = line.replace(bullet, '').replace(/^(\*\*|__)(.+)\1$/, '$2').trim();
    const area = listedArea(item, routingCityIndex);
    const marked = bullet.test(line);
    // Split only complete lists, so "Denver, CO 80205" stays one location
    // and sentences containing exceptions stay intact for the text parser.
    if (!area && !heading.test(line)) {
      const parts = item.split(/\s*(?:[,;&]|\band\b)\s*/i).filter(Boolean);
      if (parts.length > 1) {
        const places = parts.map(part => ({ line: part, item: part, area: listedArea(part, routingCityIndex), marked }));
        if (places.every(place => place.area)) return places;
      }
    }
    return [{ line, item, area, marked }];
  });
  const hasList = rows.some(row => row.marked || row.area);
  const facts = new Map<string, RoutingFact>();
  const unresolved = new Set<string>();
  const rest: string[] = [];
  let excluded = false;
  let side: 'buy' | 'sell' | 'both' = 'both';
  let places = rows.some(row => row.area);
  for (const [i, { line, item, area, marked }] of rows.entries()) {
    const next = rows[i + 1];
    const section = heading.test(line) || (hasList && !marked && !area && (line.endsWith(':') || intro.test(item)
      || ((next?.marked || next?.area) && ((excludes.test(item) && areaSection.test(item))
        || /(?:surrounding areas|metro area|county|plains|colorado)$/i.test(item)))));
    if (section) {
      excluded = excludes.test(item);
      places = areaSection.test(item) || !!next?.area;
      const buying = /\bbuyers?\b/i.test(item);
      const selling = /\bsellers?\b/i.test(item);
      side = buying === selling ? 'both' : buying ? 'buy' : 'sell';
      continue;
    }
    if (hasList && area) {
      places = true;
      if (excluded) continue;
      const detail = /\d/.test(item) ? item : area.label.replace(/, CO$/, '');
      const fact = { source, kind: 'coverage', side, detail } satisfies RoutingFact;
      facts.set(routingFactKey(fact), fact);
      continue;
    }
    if (hasList && places && placeShape.test(item) && !otherDetail.test(item)
      && !excludes.test(item) && !/\b(?:travel|drive|work|live|serve|hours?|minutes?)\b/i.test(item)) {
      if (!excluded) unresolved.add(item);
      continue;
    }
    if (excluded && marked) continue;
    rest.push(item);
  }
  const warnings: string[] = [];
  if (unresolved.size) {
    const shown = [...unresolved].slice(0, 10).join(', ');
    const extra = unresolved.size > 10 ? ' and ' + (unresolved.size - 10) + ' more' : '';
    warnings.push('Couldn’t verify a Colorado ZIP for ' + shown + extra + '. Check the spelling or add the ZIP manually.');
  }
  return { facts: [...facts.values()], remainder: rest.join('\n'), warnings };
}
