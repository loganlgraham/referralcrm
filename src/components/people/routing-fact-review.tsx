import { useId, useState, type ReactNode } from 'react';

import { linkedMc, RoutingSummary, type RoutingDetails } from '@/components/people/routing-profile-summary';
import { Button } from '@/components/ui/button';
import { selectFieldClasses } from '@/components/ui/field-group';
import { Input, Textarea } from '@/components/ui/input';
import { listedArea, type RoutingCityIndex } from '@/lib/routing-preview/coverage';
import { resolveRoutingMc, type RoutingMc } from '@/lib/routing-preview/mc';
import { routingFactKey, routingFactSchema, type PendingDeal, type RoutingFact, type ScreenshotReview } from '@/lib/routing-preview/types';
import { formatCurrencyWhole, formatDate } from '@/utils/formatters';

const kinds = { coverage: 'Coverage', strength: 'Experience', caution: 'Check first', travel: 'Travel', deal: 'Transaction' };
const sides = { buy: 'Buyer', sell: 'Seller', both: 'Buyer and seller' };
const sources = { bio: 'Agent bio', admin: 'Admin', screenshot: 'Screenshot' };

type DraftFact = RoutingFact | PendingDeal;
type Deal = Extract<DraftFact, { kind: 'deal' }>;

function propertyLocation(deal: Deal) {
  const address = deal.address?.trim() ?? '';
  const city = [deal.city, deal.state, deal.zip].filter(Boolean).join(' ');
  if (!address) return city;
  if (!address.toLowerCase().includes(deal.city.toLowerCase())) return [address, city].filter(Boolean).join(', ');
  return deal.zip && !address.endsWith(deal.zip) && !address.includes(deal.zip + '-') ? `${address} ${deal.zip}` : address;
}

export function FactSummary({ fact, mcs = [], cityIndex = {} }: { fact: DraftFact; mcs?: RoutingMc[]; cityIndex?: RoutingCityIndex }) {
  if (fact.kind === 'coverage') {
    const area = listedArea(fact.detail, cityIndex);
    return (
      <div className="min-w-0 flex-1 break-words">
        <span className="font-medium text-foreground">{area?.label ?? fact.detail}</span>
        <span className="ml-2 text-xs text-foreground-muted">Coverage · {sides[fact.side]}</span>
        {!!area && <p className="text-xs tabular-nums text-foreground-muted">{area.zipCodes.join(', ')}</p>}
      </div>
    );
  }
  const mc = fact.kind === 'deal' ? linkedMc(fact, mcs) : null;
  return (
    <div className="min-w-0 flex-1 break-words">
      <p className="text-xs text-foreground-muted">
        {kinds[fact.kind]} · {fact.side ? sides[fact.side] : 'Side unclear'} · {sources[fact.source]}
      </p>
      <p className="mt-0.5 text-sm text-foreground">
        {fact.kind === 'deal'
          ? [propertyLocation(fact), formatDate(`${fact.date}T12:00:00`), formatCurrencyWhole(fact.price * 100), fact.loan, fact.propertyType].filter(Boolean).join(' · ')
          : fact.detail}
      </p>
      {fact.kind === 'deal' && (mc || fact.loanOfficer || fact.mcId) && (
        <p className="mt-0.5 text-xs text-foreground-muted">
          {mc ? <span className="font-medium text-foreground">Matched MC · {mc.name}</span> : fact.mcId ? 'Linked MC unavailable' : 'No MC linked'}
          {fact.loanOfficer && fact.loanOfficer !== mc?.name && ` · Loan officer reported as ${fact.loanOfficer}`}
        </p>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1 text-xs font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

const emptyNote: RoutingFact = { source: 'admin', kind: 'strength', side: 'both', detail: '' };
const emptyDeal: RoutingFact = { source: 'admin', kind: 'deal', side: 'buy', city: '', zip: '', date: '', price: 0, loan: '' };

const trailingZip = /\s(\d{5})(?:-\d{4})?\s*$/;

function FactFields({ fact, mcs, citiesId, update }: {
  fact: DraftFact;
  mcs: RoutingMc[];
  citiesId: string;
  update: (value: DraftFact) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        {fact.kind !== 'deal' && (
          <Field label="Type">
            <select className={selectFieldClasses} value={fact.kind} onChange={(event) => {
              const kind = event.target.value;
              if (kind === 'coverage' || kind === 'strength' || kind === 'travel' || kind === 'caution') update({ ...fact, kind });
            }}>
              <option value="strength">Experience</option>
              <option value="coverage">Coverage</option>
              <option value="travel">Travel</option>
              <option value="caution">Check first</option>
            </select>
          </Field>
        )}
        <Field label="Side">
          <select className={selectFieldClasses} value={fact.side ?? ''} onChange={(event) => {
            const side = event.target.value;
            if (side === 'buy' || side === 'sell') update({ ...fact, side });
            else if (fact.kind !== 'deal') update({ ...fact, side: 'both' });
          }}>
            {fact.side === null && <option value="" disabled>Choose a side</option>}
            <option value="buy">Buyer</option>
            <option value="sell">Seller</option>
            {fact.kind !== 'deal' && <option value="both">Buyer and seller</option>}
          </select>
        </Field>
        {fact.kind === 'deal' && (
          <Field label="Closing date">
            <Input type="date" required value={fact.date} onChange={(event) => update({ ...fact, date: event.target.value })} />
          </Field>
        )}
      </div>
      {fact.kind === 'deal' ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
          <div className="col-span-full">
            <Field label="Full property address (optional)">
              <Input
                value={fact.address ?? ''}
                maxLength={240}
                onChange={(event) => {
                  const address = event.target.value;
                  update({ ...fact, address, zip: address.match(trailingZip)?.[1] ?? fact.zip });
                }}
              />
            </Field>
          </div>
          <Field label="City">
            <Input required value={fact.city} maxLength={80} onChange={(event) => update({ ...fact, city: event.target.value })} />
          </Field>
          <Field label="State (optional)">
            <Input maxLength={2} placeholder="CO" value={fact.state ?? ''} onChange={(event) => update({ ...fact, state: event.target.value.toUpperCase() })} />
          </Field>
          <Field label="ZIP (optional)">
            <Input inputMode="numeric" maxLength={5} value={fact.zip} onChange={(event) => {
              const zip = event.target.value.replace(/\D/g, '');
              const address = !zip || zip.length === 5
                ? fact.address?.replace(trailingZip, zip ? ' ' + zip : '')
                : fact.address;
              update({ ...fact, zip, address });
            }} />
          </Field>
          <Field label="Sale price">
            <Input
              required
              inputMode="numeric"
              placeholder="$450,000"
              value={fact.price ? formatCurrencyWhole(fact.price * 100) : ''}
              onChange={(event) => {
                const raw = event.target.value.replace(/[$,\s]/g, '');
                const match = raw.match(/^(\d+(?:\.\d+)?)([km]?)$/i);
                const price = match ? Number(match[1]) * (/k/i.test(match[2]) ? 1000 : /m/i.test(match[2]) ? 1000000 : 1) : 0;
                update({ ...fact, price: Number.isSafeInteger(price) && price <= 999999999 ? price : 0 });
              }}
            />
          </Field>
          <Field label="Loan type (optional)">
            <Input value={fact.loan} maxLength={40} onChange={(event) => update({ ...fact, loan: event.target.value })} />
          </Field>
          <Field label="Property type (optional)">
            <Input value={fact.propertyType ?? ''} maxLength={80} onChange={(event) => update({ ...fact, propertyType: event.target.value })} />
          </Field>
          <div className="col-span-full grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
            <Field label="Loan officer (optional)">
              <Input
                value={fact.loanOfficer ?? ''}
                maxLength={120}
                onChange={(event) => {
                  const loanOfficer = event.target.value;
                  update({ ...fact, loanOfficer, mcId: resolveRoutingMc(loanOfficer, mcs)?.id });
                }}
              />
            </Field>
            <Field label="Referrio MC (optional)">
              <select
                className={selectFieldClasses}
                value={fact.mcId ?? linkedMc(fact, mcs)?.id ?? ''}
                onChange={(event) => update({ ...fact, mcId: event.target.value || null })}
              >
                <option value="">No MC linked</option>
                {fact.mcId && !mcs.some(mc => mc.id === fact.mcId) && (
                  <option disabled value={fact.mcId}>Linked MC unavailable</option>
                )}
                {mcs.map(mc => <option key={mc.id} value={mc.id}>{mc.name}</option>)}
              </select>
            </Field>
          </div>
        </div>
      ) : fact.kind === 'coverage' ? (
        <Field label="Colorado city or ZIP">
          <Input
            required
            list={citiesId}
            value={fact.detail}
            placeholder="Enter one city or ZIP"
            onChange={(event) => update({ ...fact, detail: event.target.value })}
          />
        </Field>
      ) : (
        <Field label="Details">
          <Textarea
            required
            maxLength={500}
            value={fact.detail}
            placeholder="Keep any conditions and exceptions together."
            onChange={(event) => update({ ...fact, detail: event.target.value })}
          />
        </Field>
      )}
    </div>
  );
}

export type Review = ScreenshotReview & {
  facts: RoutingFact[];
  editIndex?: number;
  manual?: boolean;
};

type Props = {
  review: Review;
  agentName: string;
  details: RoutingDetails;
  saved: RoutingFact[];
  onCancel: () => void;
  onApprove: (next: RoutingFact[]) => void;
  saving: boolean;
  conflict: boolean;
};

export function RoutingFactReview({ review, agentName, details, saved, onCancel, onApprove, saving, conflict }: Props) {
  const citiesId = useId();
  const editing = review.editIndex !== undefined;
  const single = editing || Boolean(review.manual);
  const [query, setQuery] = useState('');
  const cityIndex = details.cityIndex ?? {};
  const [rows, setRows] = useState(() => {
    const drafts: DraftFact[] = review.manual ? [emptyNote] : [...review.facts, ...(review.pendingDeals ?? [])];
    // Associate the warning with the original row, even after edits change its deal key.
    return drafts.map(fact => ({
      fact, selected: true, expanded: single || fact.side === null,
      agentWarning: fact.side === null
        ? 'Referrio couldn’t confirm the agent or side. Check the screenshot before approving.'
        : review.agentWarnings?.[routingFactKey(fact)],
    }));
  });
  const updateRow = (index: number, change: Partial<(typeof rows)[number]>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const known = new Set(saved.filter((_, i) => i !== review.editIndex).map(routingFactKey));
  const accepted: RoutingFact[] = [];
  const errors = rows.map(({ fact, selected }) => {
    if (!selected) return '';
    if (fact.side === null) return 'Choose Buyer or Seller, or uncheck this deal.';
    if (fact.kind === 'coverage' && !listedArea(fact.detail, cityIndex)) {
      return 'No matching ZIPs. Enter a Colorado city or ZIP, or skip this entry.';
    }
    const result = routingFactSchema.safeParse(fact);
    if (!result.success) {
      return fact.kind === 'deal'
        ? 'Check the city, date and price. Use two letters for the state and five digits for the ZIP, or leave them blank.'
        : 'Add details about this preference.';
    }
    const key = routingFactKey(result.data);
    if (known.has(key)) return 'This entry already exists. Correct it or skip it.';
    known.add(key);
    accepted.push(result.data);
    return '';
  });
  const tooMany = saved.length + accepted.length - Number(editing) > 500;
  const allSelected = rows.every((row) => row.selected);
  const hasFlaggedSelection = rows.some(row => row.selected && row.agentWarning);
  const searchable = !single && rows.length > 6 && rows.some(row => row.fact.kind === 'coverage');
  const term = searchable ? query.trim().toLowerCase() : '';
  const shown = rows.map((row, i) => ({ ...row, i })).filter(({ fact, expanded, i }) => {
    if (!term || expanded || errors[i]) return true;
    if (fact.kind !== 'coverage') return false;
    const area = listedArea(fact.detail, cityIndex);
    return (area?.label ?? fact.detail).toLowerCase().includes(term) || area?.zipCodes.some(zip => zip.includes(term));
  });

  function approve() {
    const next = [...saved];
    if (review.editIndex !== undefined) next[review.editIndex] = accepted[0];
    else next.push(...accepted);
    onApprove(next);
  }

  return (
    <fieldset className="min-w-0 space-y-3" disabled={saving || conflict}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{editing ? 'Edit entry' : review.manual ? 'Add manually' : 'Review suggestions'}</h3>
        {review.manual && (
          <Button variant="secondary" size="sm" onClick={() => updateRow(0, { fact: rows[0].fact.kind === 'deal' ? emptyNote : emptyDeal })}>
            {rows[0].fact.kind === 'deal' ? 'Enter a preference' : 'Enter a transaction'}
          </Button>
        )}
        {!single && (
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={allSelected}
              onChange={() => setRows(rows.map((row) => ({ ...row, selected: !allSelected })))}
            />
            Select all
          </label>
        )}
      </div>
      {searchable && (
        <Input
          type="search"
          placeholder="Find a city or ZIP"
          aria-label="Find a city or ZIP in suggestions"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {rows.some(row => row.expanded && row.fact.kind === 'coverage') && (
        <datalist id={citiesId}>
          {Object.keys(cityIndex).map(city => <option key={city} value={city} />)}
        </datalist>
      )}
      <ul className="max-h-[30rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {!shown.length && <li className="p-3 text-sm text-foreground-muted">No matching cities. Try another city or ZIP.</li>}
        {shown.map(({ selected, fact, expanded, agentWarning, i }) => (
          <li key={i} className={fact.kind === 'coverage' ? 'space-y-2 px-3 py-1.5' : 'space-y-2 p-3'}>
            {!single && (
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  checked={selected}
                  aria-label={fact.kind === 'coverage' ? `Include ${fact.detail}` : `Include suggestion ${i + 1}`}
                  onChange={() => updateRow(i, { selected: !selected })}
                />
                <div className="min-w-0 flex-1">
                  <FactSummary fact={fact} mcs={details.mcs} cityIndex={cityIndex} />
                  {agentWarning && (
                    <p className="mt-1 break-words rounded-md bg-warning-soft px-2 py-1 text-xs font-medium text-foreground">
                      {agentWarning}
                    </p>
                  )}
                </div>
                <Button size="sm" variant="ghost" onClick={() => updateRow(i, { expanded: !expanded })} aria-expanded={expanded}
                  aria-label={fact.kind === 'coverage' && !expanded ? `Edit ${fact.detail}` : undefined}>
                  {expanded ? 'Done' : 'Edit'}
                </Button>
              </div>
            )}
            {expanded && <FactFields fact={fact} citiesId={citiesId} mcs={details.mcs ?? []} update={(value) => updateRow(i, { fact: value })} />}
            {errors[i] && <p className="text-xs text-foreground-muted">{errors[i]}</p>}
          </li>
        ))}
      </ul>
      {term && <p role="status" className="text-xs text-foreground-muted">Showing {shown.length} of {rows.length}. Select all and approval apply to the full list.</p>}
      <RoutingSummary facts={accepted} details={details} preview />
      {tooMany && <p role="alert" className="text-sm text-danger">This would exceed the limit of 500 entries. Choose fewer suggestions.</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!single && <span className="mr-auto text-xs text-foreground-muted">{rows.filter(row => row.selected).length} of {rows.length} selected</span>}
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button loading={saving} disabled={!accepted.length || errors.some(Boolean) || tooMany} onClick={approve}>
          {editing ? 'Save changes' : review.manual ? 'Approve entry' : hasFlaggedSelection ? 'Approve for ' + agentName : 'Approve selected'}
        </Button>
      </div>
    </fieldset>
  );
}
