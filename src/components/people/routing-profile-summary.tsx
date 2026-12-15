import { placeKey, routingCoverage, type RoutingArea, type RoutingCityIndex } from '@/lib/routing-preview/coverage';
import { resolveRoutingMc, type RoutingMc } from '@/lib/routing-preview/mc';
import type { RoutingFact } from '@/lib/routing-preview/types';
import { formatCurrencyWhole, formatDate } from '@/utils/formatters';

export type RoutingDetails = { mcs?: RoutingMc[]; coverage?: RoutingArea[]; cityIndex?: RoutingCityIndex };
type Deal = Extract<RoutingFact, { kind: 'deal' }>;

export function linkedMc(fact: Pick<Deal, 'mcId' | 'loanOfficer'>, mcs: RoutingMc[]) {
  if (fact.mcId === undefined) return fact.loanOfficer ? resolveRoutingMc(fact.loanOfficer, mcs) : null;
  return mcs.find(mc => mc.id === fact.mcId) ?? null;
}

function countLabel(n: number, label: string) {
  return `${n} ${label}${n === 1 ? '' : 's'}`;
}

function zipList(zips: Set<string>) {
  return Array.from(zips).slice(0, 8).join(', ') + (zips.size > 8 ? ` + ${zips.size - 8} more` : '');
}

function namedAreas(areas: RoutingArea[]) {
  return new Set(areas.map(area => placeKey(area.label)).filter(label => label && !/^\d{5}$/.test(label)));
}

function cityCount(count: number) {
  return count === 1 ? '1 city' : `${count} cities`;
}

export function coverageNotice(before: RoutingArea[] | undefined, after: RoutingArea[] | undefined) {
  if (!before || !after) return '';
  const known = new Set(before.flatMap(area => area.zipCodes));
  const current = new Set(after.flatMap(area => area.zipCodes));
  const added = new Set([...current].filter(zip => !known.has(zip)));
  const removed = new Set([...known].filter(zip => !current.has(zip)));
  const priorNames = namedAreas(before);
  const names = namedAreas(after);
  const addedNames = [...names].filter(name => !priorNames.has(name)).length;
  const removedNames = [...priorNames].filter(name => !names.has(name)).length;
  return [
    addedNames ? `Added ${cityCount(addedNames)}` : '',
    removedNames ? `Removed ${cityCount(removedNames)}` : '',
    added.size ? `Added ${countLabel(added.size, 'ZIP')} to coverage · ${zipList(added)}` : '',
    removed.size ? `Removed ${countLabel(removed.size, 'ZIP')} from coverage · ${zipList(removed)}` : '',
    addedNames && !added.size ? '0 new ZIPs' : '',
  ].filter(Boolean).join(' · ');
}

function DealSummary({ deals, mcs }: { deals: Deal[]; mcs: RoutingMc[] }) {
  const buyers = deals.filter(deal => deal.side === 'buy').length;
  const matches = new Map<string, { name: string; count: number }>();
  const loans = new Map<string, number>();
  let matched = 0;
  for (const deal of deals) {
    if (deal.loan) loans.set(deal.loan, (loans.get(deal.loan) ?? 0) + 1);
    const mc = linkedMc(deal, mcs);
    if (mc) {
      matched++;
      matches.set(mc.id, { name: mc.name, count: (matches.get(mc.id)?.count ?? 0) + 1 });
    }
  }
  const totals = [
    buyers && buyers + ' buyer-side',
    buyers < deals.length && (deals.length - buyers) + ' seller-side',
    ...Array.from(loans, ([label, n]) => `${n} ${label}`),
  ].filter(Boolean);
  const days = deals.map(deal => deal.date).sort();
  const prices = deals.map(deal => deal.price);
  const period = [...new Set([days[0], days[days.length - 1]])].map(day => formatDate(day + 'T12:00:00')).join(' – ');
  const range = [...new Set([Math.min(...prices), Math.max(...prices)])].map(price => formatCurrencyWhole(price * 100)).join('–');
  return (
    <div className="space-y-1">
      <p>
        <span className="font-semibold">{countLabel(deals.length, 'transaction')}</span>
        <span className="text-foreground-muted"> · {totals.join(' · ')}</span>
      </p>
      <p className="text-foreground-muted">{period} · {range}</p>
      {matched ? (
        <details>
          <summary className="cursor-pointer font-medium">
            {countLabel(matches.size, 'MC')} matched on {matched} of {countLabel(deals.length, 'transaction')}
          </summary>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-foreground-muted">
            {Array.from(matches, ([id, { name, count }]) => <li key={id}>{name} ({count})</li>)}
          </ul>
        </details>
      ) : <p className="text-foreground-muted">No matching MCs</p>}
    </div>
  );
}

export function RoutingSummary({
  facts, details, preview = false,
}: {
  facts: RoutingFact[];
  details: RoutingDetails;
  preview?: boolean;
}) {
  const { coverage, cityIndex, mcs = [] } = details;
  const deals = facts.filter(fact => fact.kind === 'deal');
  const groups = preview ? routingCoverage(facts, cityIndex) : coverage ?? [];
  const cities = namedAreas(groups).size;
  const hasCityList = facts.some(fact => fact.kind === 'coverage');
  const known = new Set(preview ? coverage?.flatMap(area => area.zipCodes) : []);
  const zips = new Set<string>();
  const changes = groups.map(({ label, zipCodes }) => {
    const selected = zipCodes.filter(zip => !known.has(zip));
    selected.forEach(zip => zips.add(zip));
    return { label, zipCodes: selected };
  }).filter(area => area.zipCodes.length);
  if (!deals.length && !groups.length) return null;
  const summary = preview
    ? coverage ? `${countLabel(zips.size, 'new ZIP')} will be added to Areas covered` : `${countLabel(zips.size, 'ZIP')} found`
    : `Areas covered · ${countLabel(zips.size, 'ZIP')}`;
  return (
    <div className="space-y-2 break-words rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5">
      {deals.length > 0 && <DealSummary deals={deals} mcs={mcs} />}
      {cities > 0 && (
        <p className="font-semibold">
          {cityCount(cities)} {preview ? 'selected' : 'in Areas covered'}
          {preview && ` · ${countLabel(new Set(groups.flatMap(group => group.zipCodes)).size, 'unique ZIP')}`}
        </p>
      )}
      {zips.size ? (
        hasCityList ? (
          <p>{preview ? summary : countLabel(zips.size, 'unique ZIP')} · <span className="tabular-nums">{zipList(zips)}</span></p>
        ) : (
          <details>
            <summary className="cursor-pointer font-medium">
              {summary}
              <span className="ml-2 font-normal tabular-nums text-foreground-muted">
                {zipList(zips)}
              </span>
            </summary>
            <ul className="mt-1 max-h-36 overflow-auto text-foreground-muted">
              {changes.map(({ label, zipCodes }) => (
                <li key={label}><span className="font-medium text-foreground">{label}</span> · {zipCodes.join(', ')}</li>
              ))}
            </ul>
          </details>
        )
      ) : preview && groups.length > 0 && (
        <p className="text-foreground-muted"><span>0 new ZIPs · </span><span>All selected ZIPs are already covered.</span></p>
      )}
    </div>
  );
}
