'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeftRight, ArrowUpRight, CheckCircle2, ChevronRight, Info, MapPin, MessageSquare, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Input, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { AGENT_RECOMMENDATION_POLICY } from '@/lib/recommendations/agent-policy-config';
import type { RoutingPreviewData } from '@/lib/routing-preview/match';
import { GEOGRAPHY_POINTS, POINTS_PER_NEED, PREVIEW_POINTS } from '@/lib/routing-preview/scoring';

type Mode = 'import' | 'ignore' | 'test';
type Pick = RoutingPreviewData['candidates'][number];

const performanceLabels = {
  overall: 'Overall close rate',
  mc: 'Close rate with this MC',
  contract: 'Under contract conversion',
  workload: 'Workload',
} as const;
const performanceKeys = Object.keys(performanceLabels) as (keyof typeof performanceLabels)[];
const performanceMax = performanceKeys.reduce((total, key) => total + PREVIEW_POINTS[key], 0);

export const noEligibleAhaAgent = 'No active AHA agent has both a verified Follow Up Boss link and enough Referrio referral history. Choose an agent manually.';

export function AhaRoutingGuide() {
  return (
    <div className="mt-2 space-y-3 break-words text-xs leading-5 text-foreground-muted">
      <p>
        Active AHA agents need a verified Follow Up Boss link and at least {AGENT_RECOMMENDATION_POLICY.minResolvedForEvidence} finished Referrio referrals
        in the last {AGENT_RECOMMENDATION_POLICY.windowMonths} months. At least 60% of the outcomes reviewed must be known.
      </p>
      <div>
        <p className="font-semibold text-foreground">Active model · 100 points</p>
        <dl className="mt-1 divide-y divide-border">
          {performanceKeys.map(key => (
            <div key={key} className="flex justify-between gap-2 py-0.5">
              <dt>{performanceLabels[key]}</dt>
              <dd className="font-medium tabular-nums text-foreground">{PREVIEW_POINTS[key]}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-2 py-0.5">
            <dt>Geography</dt><dd className="font-medium tabular-nums text-foreground">{PREVIEW_POINTS.geography}</dd>
          </div>
          <div className="flex justify-between gap-2 py-0.5">
            <dt>MC note match</dt><dd className="font-medium tabular-nums text-foreground">{PREVIEW_POINTS.noteMatch}</dd>
          </div>
        </dl>
        <p className="mt-1">Rates account for sample size. Lighter workloads score higher.</p>
      </div>
      <div>
        <p><strong>Geography.</strong> Only the strongest match counts. We use closings from the last 24 months on the same side of the transaction.</p>
        <ul className="my-1">
          <li><strong>{GEOGRAPHY_POINTS.threeOrMore}</strong> · 3 or more closings in one search ZIP</li>
          <li><strong>{GEOGRAPHY_POINTS.oneOrTwo}</strong> · 1 or 2 closings in one search ZIP</li>
          <li><strong>{GEOGRAPHY_POINTS.nearby}</strong> · A closing within 10 miles, measured between ZIP centers</li>
          <li><strong>{GEOGRAPHY_POINTS.coverage}</strong> · Stated coverage of the search area</li>
        </ul>
        <p>The most recent closing breaks ties between ZIPs. Duplicate closings count once, using the Referrio record when available.</p>
      </div>
      <p><strong>MC note.</strong> A need in the incoming note earns {POINTS_PER_NEED} points if it matches approved experience or a recent deal. Each need counts once, up to {PREVIEW_POINTS.noteMatch} points. Locations count only toward geography. A missing note earns zero.</p>
      <p>Equal scores keep the previous v1 routing order. Agents marked “Check first” cannot move ahead.</p>
    </div>
  );
}

function PerformanceBreakdown({ agent }: { agent: Pick }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-foreground-muted transition-transform group-open:rotate-90" />
        <span className="flex-1">Performance &amp; workload</span>
        <span className="shrink-0 px-1.5 text-xs font-semibold tabular-nums">{agent.baseScore.toFixed(1)} / {performanceMax}</span>
      </summary>
      <dl className="space-y-1.5 px-3 pb-3 pl-9 text-xs">
        {performanceKeys.map(key => (
          <div key={key} className="flex items-baseline justify-between gap-2">
            <dt className="text-foreground-muted">{performanceLabels[key]}</dt>
            <dd className="shrink-0 px-1.5 tabular-nums">{agent.breakdown[key].toFixed(1)} / {PREVIEW_POINTS[key]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function FitRow({ factor, points, reason, detail }: {
  factor: 'geography' | 'noteMatch';
  points: number;
  reason?: string;
  detail?: string;
}) {
  const Icon = factor === 'geography' ? MapPin : MessageSquare;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 px-3 py-2">
      <dt className="flex items-center gap-2 text-sm font-medium">
        <Icon aria-hidden className="size-4 shrink-0 text-foreground-muted" />{factor === 'geography' ? 'Geography' : 'MC note match'}
      </dt>
      <dd className={cn('rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums',
        points ? 'bg-success-soft text-foreground' : 'text-foreground-muted')}>
        {points} / {PREVIEW_POINTS[factor]}
      </dd>
      {reason && <dd className="col-span-2 mt-1 break-words pl-6 text-xs leading-5">{reason}</dd>}
      {detail && <dd className="col-span-2 break-words pl-6 text-xs leading-5 text-foreground-muted">{detail}</dd>}
    </div>
  );
}

function Candidate({ agent, label, highlight }: { agent: Pick; label: string; highlight?: boolean }) {
  const { geography, noteMatch, matches } = agent;
  return (
    <section className={cn('min-w-0 rounded-xl border p-4', highlight ? 'border-border-strong bg-surface-muted/40' : 'border-border bg-surface')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-eyebrow text-foreground-muted">{label}</p>
        {agent.checks.length > 0 && <span className="rounded bg-warning-soft px-2 py-1 text-xs font-medium text-warning-foreground">Check first</span>}
      </div>
      <Link className="mt-1 inline-flex items-center gap-1 font-display text-lg font-bold tracking-tight hover:underline"
        href={'/agents/' + agent.id} target="_blank" rel="noopener noreferrer">
        {agent.name}<ArrowUpRight aria-hidden className="size-4 text-foreground-subtle" />
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 tabular-nums">
        <p className="text-xs text-foreground-muted">Active model score
          <strong className="ml-1 text-lg text-foreground">{agent.previewScore.toFixed(1)}</strong> / 100
        </p>
        <p className="pb-0.5 text-xs text-foreground-muted">Previous v1 score {agent.score.toFixed(1)}</p>
      </div>
      <div className="mt-2 divide-y divide-border rounded-lg bg-surface-muted ring-1 ring-inset ring-border">
        <PerformanceBreakdown agent={agent} />
        <dl className="divide-y divide-border">
          <FitRow factor="geography" points={geography?.points ?? 0} reason={geography?.reason} detail={geography?.sources} />
          <FitRow factor="noteMatch" points={noteMatch.points} reason={noteMatch.topics.join(' · ')}
            detail={noteMatch.dealTopics.length ? 'Matched in past deals · ' + noteMatch.dealTopics.join(', ') : undefined} />
        </dl>
      </div>
      {(agent.checks.length > 0 || matches.length > 0) ? (
        <ul className="mt-2 space-y-2 break-words text-sm leading-5 text-foreground-muted">
          {agent.checks.map(reason => <li key={reason} className="flex gap-2"><Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /><span>{reason}</span></li>)}
          {matches.map(reason => <li key={reason} className="flex gap-2"><CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /><span>{reason}</span></li>)}
        </ul>
      ) : !agent.bonus && !agent.travel?.length && !agent.context?.length && (
        <p className="mt-2 text-sm text-foreground-muted">{agent.hasProfile ? 'No specific overlap with these referral details.' : 'No matching evidence yet.'}</p>
      )}
      {agent.travel?.map(note => <p key={note} className="mt-2 break-words text-xs text-foreground-muted"><strong>Confirm travel</strong> · {note}</p>)}
      {!!agent.context?.length && (
        <details className="mt-2 text-xs leading-5 text-foreground-muted">
          <summary className="cursor-pointer font-medium">Related deals · no extra points</summary>
          {agent.context.map(item => <p key={item} className="mt-1 break-words">{item}</p>)}
        </details>
      )}
    </section>
  );
}

function Results({ data }: { data: RoutingPreviewData }) {
  const baseline = data.candidates.find(agent => agent.id === data.originalId);
  const active = data.candidates.find(agent => agent.id === data.suggestedId);
  const changed = baseline && active && baseline.id !== active.id;
  const others = data.candidates.filter(a => a.id !== data.suggestedId && a.id !== data.originalId)
    .sort((a, b) => b.previewScore - a.previewScore);
  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h3 className="font-display text-base font-semibold">{changed ? 'Different suggested agents' : baseline && active ? 'Same suggested agent' : 'No automatic pick'}</h3>
        <span className="text-xs text-foreground-muted">{data.candidates.length} of {data.poolSize} AHA agents eligible</span>
      </div>
      {baseline && active ? (
        <div className={cn('grid gap-3', changed && 'sm:grid-cols-2')}>
          {changed && <Candidate label="Previous v1 pick" agent={baseline} />}
          <Candidate label={changed ? 'Active model pick' : 'Both models'} agent={active} highlight />
        </div>
      ) : (
        <p className="text-sm text-foreground-muted">{noEligibleAhaAgent}</p>
      )}
      {!!others.length && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Other eligible agents ({others.length})</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {others.map(agent => <Candidate key={agent.id} agent={agent} label="Alternative" />)}
          </div>
        </details>
      )}
      <details className="text-xs leading-5 text-foreground-muted">
        <summary className="cursor-pointer font-medium">How routing is calculated</summary>
        <p className="mt-2">Both models compare the same eligible agents. The previous v1 model used only close rates, under contract conversion and workload. The active model also considers geography and needs in the MC’s email.</p>
        <AhaRoutingGuide />
        <p className="mt-2">Similar prices and past work with the MC provide context only. Comparable deals match on at least two of market, price within 15%, financing and property type.</p>
      </details>
    </div>
  );
}

export function RoutingComparison({ referralId, revision = 0, allowTestZip = false }: {
  referralId: string;
  revision?: number;
  allowTestZip?: boolean;
}) {
  const [data, setData] = useState<RoutingPreviewData>();
  const [mode, setMode] = useState<Mode>('import');
  const [draft, setDraft] = useState('');
  const [test, setTest] = useState('');
  const [zipDraft, setZipDraft] = useState('');
  const [appliedZip, setAppliedZip] = useState('');
  const testZip = allowTestZip && appliedZip ? appliedZip : undefined;
  const validZip = /^\d{5}$/.test(zipDraft);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    async function load() {
      try {
        const res = await fetch('/api/referrals/' + referralId + '/routing-preview', {
          method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ testZip, testNote: mode === 'import' ? undefined : mode === 'test' ? test : '' }),
          signal: controller.signal,
        });
        const result = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) setError(result.error || 'Unable to compare agents.');
        else setData(result);
      } catch {
        if (!controller.signal.aborted) setError('Unable to compare routing models. Try again.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [mode, test, testZip, referralId, refresh, revision]);

  const needs = data?.needs;
  const recognized = needs ? [...needs.noteTopics, ...needs.noteCities] : [];
  const pending = mode === 'test' && draft !== test;
  return (
    <div className="space-y-5" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {needs && !error && (
            <>
              <p className="font-display font-semibold">
                {[needs.side === 'buy' ? 'Buyer' : 'Seller', needs.cities.join(', '), needs.price ? '$' + needs.price.toLocaleString('en-US') : '', needs.loan].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-1 text-xs tabular-nums text-foreground-muted">
                {testZip && needs.zips.includes(testZip) ? 'Test ZIP' : needs.zips.length > 1 ? 'Search ZIPs' : 'Search ZIP'} · {needs.zips.join(', ') || 'None provided'}
              </p>
            </>
          )}
        </div>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => setRefresh(n => n + 1)} leadingIcon={<RefreshCw className="size-3.5" aria-hidden />}>Refresh</Button>
      </div>
      {allowTestZip && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (validZip && !loading) setAppliedZip(zipDraft);
          }}
        >
          <label className="flex items-center gap-2 text-sm font-medium">
            Try a ZIP
            <Input
              className="h-8 w-24 tabular-nums"
              inputMode="numeric"
              autoComplete="off"
              placeholder="5 digits"
              pattern="[0-9]{5}"
              value={zipDraft}
              onChange={event => setZipDraft(event.target.value.trim())}
            />
          </label>
          <Button type="submit" size="sm" variant="secondary" disabled={!validZip || zipDraft === testZip || loading}>Apply ZIP</Button>
          {(testZip || zipDraft) && <Button size="sm" variant="ghost" onClick={() => { setZipDraft(''); setAppliedZip(''); }}>Clear</Button>}
          <span className="text-xs text-foreground-muted">
            {zipDraft && !validZip ? 'Enter five digits.' : 'Test ZIPs apply only to this comparison and are never saved.'}
          </span>
        </form>
      )}
      {data && (
        <section className="space-y-3 rounded-xl border border-border bg-surface-muted/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">MC notes{data.imported && !data.originalEmail && mode === 'import' && <span className="font-normal text-foreground-muted"> · Saved import</span>}</h3>
            <div role="group" aria-label="Note source" className="flex flex-wrap gap-1">
              {(['import', 'ignore', 'test'] as const).map(option => (
                <Button key={option} size="sm" variant={mode === option ? 'primary' : 'ghost'} aria-pressed={mode === option}
                  onClick={() => setMode(option)}>
                  {option === 'import' ? 'From email' : option === 'ignore' ? 'Without note' : 'Try a note'}
                </Button>
              ))}
            </div>
          </div>
          {mode === 'test' ? (
            <div className="space-y-2">
              <Textarea aria-label="Test MC note" maxLength={4000} rows={3} placeholder="First-time buyer looking for a condo…" value={draft} onChange={e => setDraft(e.target.value)} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-foreground-muted">Test notes are never saved.</p>
                <Button size="sm" onClick={() => setTest(draft)} disabled={!pending || loading}>Compare agents</Button>
              </div>
            </div>
          ) : <p className="max-h-36 overflow-auto whitespace-pre-wrap break-words text-sm text-foreground-muted">
            {mode === 'ignore' ? 'Using the referral fields alone.' : data.imported || 'No visible MC note was included in this import.'}
          </p>}
          {mode !== 'ignore' && !pending && !loading && !error && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
              {recognized.length ? <>Recognized in this note{recognized.map(topic =>
                <span key={topic} className="rounded-md border border-border bg-surface px-2 py-1 font-medium text-foreground">{topic}</span>)}</>
                : 'No supported topics found in this note.'}
            </div>
          )}
        </section>
      )}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p>
        : loading ? <p role="status" className="text-sm text-foreground-muted">Comparing agents…</p>
          : pending ? <p className="text-sm text-foreground-muted">Choose Compare agents to test this note.</p>
            : data && <Results data={data} />}
    </div>
  );
}

export function RoutingPreview({ referralId }: { referralId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 text-left text-sm font-semibold hover:underline">
        <ArrowLeftRight aria-hidden className="size-4" />Compare AHA routing<ChevronRight aria-hidden className="ml-auto size-4" />
      </button>
      {open && (
        <Modal isOpen onClose={() => setOpen(false)} size="lg" eyebrow="AHA email leads" title="Compare AHA routing"
          description="Compare the previous v1 model with the active 100-point model. Test edits are never saved. This comparison won’t change assignments, KPIs or Follow Up Boss.">
          <div className="p-5"><RoutingComparison referralId={referralId} /></div>
        </Modal>
      )}
    </>
  );
}
