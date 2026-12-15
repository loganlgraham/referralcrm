'use client';

import { ChevronDown, ImagePlus, Undo2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type ClipboardEvent } from 'react';
import useSWR from 'swr';

import { AgentCoverageList } from '@/components/people/agent-coverage-list';
import { FactSummary, RoutingFactReview, type Review } from '@/components/people/routing-fact-review';
import { coverageNotice, RoutingSummary, type RoutingDetails } from '@/components/people/routing-profile-summary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedToggle } from '@/components/ui/field-group';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { listedArea } from '@/lib/routing-preview/coverage';
import { routingFactKey, type RoutingFact, type ScreenshotReview } from '@/lib/routing-preview/types';
import { fetcher } from '@/utils/fetcher';

type Profile = RoutingDetails & { version: number; bio: string; facts: RoutingFact[] };
type Props = {
  agentId: string;
  agentName: string;
  defaultOpen?: boolean;
  localOnly?: boolean;
  onSaved?: (facts: RoutingFact[]) => void;
};
type Source = RoutingFact['source'];
type Analysis = ScreenshotReview & { facts: RoutingFact[]; warnings: string[]; suggestedProfile?: { id: string; name: string } };

const sources: { value: Source; label: string }[] = [
  { value: 'admin', label: 'Paste text' },
  { value: 'screenshot', label: 'Screenshot' },
  { value: 'bio', label: 'Agent bio' },
];

export function AgentRoutingProfile({ agentId, agentName, defaultOpen, localOnly, onSaved }: Props) {
  const id = useId();
  const [state, setState] = useState(defaultOpen ? 'open' : 'initial');
  const expanded = state === 'open';

  return (
    <section id="routing-profile" className="scroll-mt-6 rounded-card border border-border bg-surface-raised shadow-card">
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setState(expanded ? 'closed' : 'open')}
          className="flex w-full items-center gap-3 rounded-card p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-eyebrow text-foreground-muted">Routing profile</span>
          <Badge>{localOnly ? 'Local lab' : 'Admin only'}</Badge>
          <ChevronDown aria-hidden className={cn('ml-auto size-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
        </button>
      </h2>
      <div id={id} hidden={!expanded}>
        {state !== 'initial' && (
          <RoutingEditor key={agentId} agentId={agentId} agentName={agentName} localOnly={localOnly} onSaved={onSaved} />
        )}
      </div>
    </section>
  );
}

function RoutingEditor({ agentId, agentName, localOnly, onSaved }: Props) {
  const router = useRouter();
  const analysisNotice = useId();
  const endpoint = `/api/agents/${agentId}/routing-profile`;
  // Keep a consistent profile version for the entire review. The server rejects stale edits.
  const { data, error, mutate, isValidating } = useSWR<Profile>(endpoint, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  });
  const upload = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source>('admin');
  const [text, setText] = useState('');
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState<'reading' | 'analyzing' | 'saving' | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [suggestedProfile, setSuggestedProfile] = useState<Analysis['suggestedProfile']>();
  const [review, setReview] = useState<Review | null>(null);
  const [undo, setUndo] = useState<RoutingFact[] | null>(null);
  const [notice, setNotice] = useState<{ message: string; coverage: string } | null>(null);
  const [failure, setFailure] = useState('');
  const [conflict, setConflict] = useState(false);

  function clearMessages() {
    setFailure('');
    setNotice(null);
    setWarnings([]);
    setSuggestedProfile(undefined);
  }

  function cancelReview() {
    clearMessages();
    setReview(null);
    setImage('');
  }

  function selectSource(next: Source) {
    if (next === source) return;
    clearMessages();
    setImage('');
    setSource(next);
  }

  function readFile(file: File) {
    if (busy) return;
    selectSource('screenshot');
    clearMessages();
    setImage('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setFailure('Use a PNG, JPEG or WebP image up to 3 MB.');
      return;
    }
    setBusy('reading');
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.onerror = () => setFailure('Couldn’t read the image. Choose another screenshot.');
    reader.onloadend = () => setBusy(null);
    reader.readAsDataURL(file);
  }

  function paste(event: ClipboardEvent) {
    const file = event.clipboardData.files?.[0];
    if (!file) return;
    event.preventDefault();
    readFile(file);
  }

  async function analyze() {
    if (!data || busy) return;
    clearMessages();
    setBusy('analyzing');
    try {
      const body = source === 'bio' ? { source } : source === 'screenshot' ? { source, image } : { source, text };
      const response = await fetch(`${endpoint}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        setFailure(result.error || 'Couldn’t analyze this information. Try entering it manually.');
        return;
      }
      const { facts, warnings: analysisWarnings, agentWarnings, pendingDeals }: Analysis = result;
      setSuggestedProfile(result.suggestedProfile);
      const issues = [...analysisWarnings];
      const seen = new Set(data.facts.map(routingFactKey));
      const fresh = facts.filter((fact) => {
        const key = routingFactKey(fact);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const skipped = facts.length - fresh.length;
      if (skipped) issues.push(`Skipped ${skipped} duplicate ${skipped === 1 ? 'entry' : 'entries'}.`);
      const hasRows = fresh.length > 0 || Boolean(pendingDeals?.length);
      if (!hasRows && !issues.length) issues.push('No new entries were found. Try adding one manually.');
      setWarnings(issues);
      if (hasRows) setReview({ facts: fresh, agentWarnings, pendingDeals });
      else setImage('');
    } catch {
      setFailure('Couldn’t analyze this information. Try again or add an entry manually.');
    } finally {
      setBusy(null);
    }
  }

  async function save(facts: RoutingFact[], message: string, restoring = false) {
    if (!data || busy || conflict) return;
    setFailure('');
    setNotice(null);
    setBusy('saving');
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: data.version, facts }),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        setFailure(result.error || 'Couldn’t save the routing profile. Try again.');
        return;
      }
      await mutate(result, false);
      setUndo(restoring ? null : data.facts);
      if (review && !review.manual && review.editIndex === undefined) {
        setText('');
        setImage('');
      }
      setReview(null);
      setWarnings([]);
      setSuggestedProfile(undefined);
      setNotice({ message, coverage: coverageNotice(data.coverage, result.coverage) });
      if (onSaved) onSaved(result.facts);
      else if (JSON.stringify(result.coverage) !== JSON.stringify(data.coverage)) router.refresh();
    } catch {
      setConflict(true);
      setFailure('Couldn’t confirm your changes. Reload the profile before retrying.');
    } finally {
      setBusy(null);
    }
  }

  if (!data || error) {
    return (
      <div className="px-4 pb-4 text-sm">
        {error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">Couldn’t load the routing profile.</p>
            <Button variant="secondary" size="sm" onClick={() => void mutate()}>Retry</Button>
          </div>
        ) : <p role="status">Loading routing profile…</p>}
      </div>
    );
  }

  const contents = source === 'bio' ? data.bio : source === 'screenshot' ? image : text;
  const tooLong = source === 'admin' && text.length > 10000;
  const spreadsheet = source === 'admin' && text.trim().includes('\t');
  const analyzing = busy === 'analyzing';
  const saving = busy === 'saving';
  const disabled = Boolean(busy) || isValidating || conflict;

  const entryActions = (fact: RoutingFact, i: number) => (
    <div className="flex">
      <Button size="sm" variant="ghost" aria-label={fact.kind === 'coverage' ? `Edit ${fact.detail}` : undefined} onClick={() => {
        clearMessages();
        setReview({ facts: [fact], editIndex: i });
      }}>Edit</Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-danger"
        aria-label={fact.kind === 'coverage' ? `Remove ${fact.detail}` : undefined}
        onClick={() => void save(data.facts.filter((_, index) => index !== i), 'Entry removed.')}
      >
        Remove
      </Button>
    </div>
  );
  const locations = data.facts.flatMap((fact, i) => {
    if (fact.kind !== 'coverage') return [];
    const area = listedArea(fact.detail, data.cityIndex ?? {});
    const audience = fact.side === 'both' ? 'Buyer and seller' : fact.side === 'buy' ? 'Buyer' : 'Seller';
    return [{
      id: routingFactKey(fact),
      label: area?.label ?? fact.detail,
      zipCodes: area?.zipCodes ?? [],
      caption: `${audience} · ${fact.source === 'bio' ? 'Agent bio' : 'Admin'}`,
      actions: entryActions(fact, i),
    }];
  });

  return (
    <div className="space-y-4 px-4 pb-4 text-sm">
      <p className="text-foreground-muted">
        {localOnly
          ? `Changes to ${agentName} stay in this local lab and affect only sample data.`
          : `Approved entries for ${agentName} are used for routing new referrals. Existing assignments and KPIs stay unchanged.`}
        {' '}Approving, editing or removing locations updates the agent’s <strong>Areas covered</strong>.
      </p>

      {!review ? (
        <fieldset disabled={disabled} onPaste={paste} className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedToggle ariaLabel="Information source" options={sources} value={source} onChange={selectSource} className="flex-wrap" />
            <Button size="sm" variant="secondary" onClick={() => { clearMessages(); setReview({ facts: [], manual: true }); }}>
              Add manually
            </Button>
          </div>
          <p id={analysisNotice} className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-foreground-muted">
            {localOnly ? 'Analysis runs locally.' : spreadsheet ? 'Referrio reads spreadsheet rows directly.'
              : source === 'bio'
              ? 'When you choose Analyze bio, Referrio may send the agent’s bio to OpenAI for processing.'
              : 'When you choose Analyze, Referrio may send your text or screenshot to OpenAI for processing.'}
            {source !== 'bio' && ' Remove client names, contact details and loan numbers first.'}
            {source === 'screenshot' && ' Referrio saves approved details and discards the image.'}
          </p>
          {source === 'admin' ? (
            <div className="space-y-2">
              <Textarea
                aria-label="Routing notes"
                aria-describedby={analysisNotice}
                placeholder="Paste a list of cities, travel limits, specialties or situations to check first. You can also paste a screenshot or spreadsheet rows with headers."
                value={text}
                invalid={tooLong}
                onChange={(event) => { clearMessages(); setText(event.target.value); }}
                rows={5}
              />
              {tooLong && <p role="alert" className="text-xs text-danger">Use up to 10,000 characters at a time.</p>}
              {spreadsheet && <p className="text-xs text-foreground-muted">Include Side, Buyer Agent or List Agent, Date, City or Address, and Sold Price. Add ZIP, Loan Officer, Type and Property Type when available.</p>}
            </div>
          ) : source === 'bio' ? (
            <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-surface-muted p-3">
              {data.bio || `${agentName} hasn’t added a bio yet.`}
            </p>
          ) : (
            <div
              role="group"
              aria-label="Paste or upload a screenshot"
              tabIndex={0}
              className="rounded-lg border border-dashed border-border-strong bg-surface-muted p-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <input
                aria-label="Transaction screenshot"
                aria-describedby={analysisNotice}
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp"
                ref={upload}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) readFile(file);
                  event.target.value = '';
                }}
              />
              {image ? (
                <Image unoptimized src={image} width={1000} height={400} alt="Selected transaction screenshot" className="mx-auto mb-3 h-auto max-h-72 w-auto object-contain" />
              ) : (
                <p className="mb-2 text-sm font-medium">Paste a screenshot here or choose an image.</p>
              )}
              <Button variant="secondary" size="sm" aria-describedby={analysisNotice} onClick={() => upload.current?.click()} loading={busy === 'reading'} leadingIcon={<ImagePlus aria-hidden className="size-4" />}>
                {image ? 'Replace image' : 'Choose image'}
              </Button>
              {image && <Button size="sm" variant="ghost" onClick={() => { clearMessages(); setImage(''); }}>Remove image</Button>}
              <p className="mt-2 text-xs text-foreground-muted">PNG, JPEG or WebP up to 3 MB. Include headers, agent names, sides, addresses and loan officers.</p>
            </div>
          )}
          <div className="flex justify-end">
            <Button aria-describedby={analysisNotice} loading={analyzing} disabled={!contents.trim() || tooLong} onClick={() => void analyze()}>
              {analyzing ? 'Analyzing…' : source === 'admin' ? 'Analyze text' : source === 'screenshot' ? 'Analyze screenshot' : 'Analyze bio'}
            </Button>
          </div>
        </fieldset>
      ) : !review.manual && review.editIndex === undefined ? (
        <details className="rounded-lg border border-border bg-surface-muted p-3">
          <summary className="cursor-pointer font-medium">View original {source === 'bio' ? 'bio' : source === 'admin' ? 'text' : 'screenshot'}</summary>
          {source === 'screenshot'
            ? <Image unoptimized src={image} width={1000} height={400} alt="Original transaction screenshot" className="mt-3 h-auto w-full" />
            : <p className="mt-2 whitespace-pre-wrap break-words">{contents}</p>}
        </details>
      ) : null}

      {warnings.length > 0 && (
        <ul role="status" className="space-y-1 rounded-lg bg-warning-soft p-3 text-xs text-foreground">
          {warnings.map((message, i) => <li key={i}>{message}</li>)}
          {suggestedProfile && (
            <li>
              <Link className="inline-block py-1 font-semibold underline underline-offset-2"
                href={`/agents/${suggestedProfile.id}?routing=1#routing-profile`}>
                Open {suggestedProfile.name}’s routing profile
              </Link>
            </li>
          )}
        </ul>
      )}

      {review && (
        <RoutingFactReview
          review={review}
          agentName={agentName}
          saved={data.facts}
          details={data}
          onCancel={cancelReview}
          saving={saving}
          conflict={conflict}
          onApprove={(next) => void save(next, review.editIndex !== undefined ? 'Entry updated.' : localOnly ? 'Sample routing profile updated.' : 'Routing profile updated.')}
        />
      )}

      {failure && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft p-3">
          <p role="alert" className="text-danger">{failure}</p>
          {conflict && (
            <Button variant="secondary" size="sm" onClick={() => {
              cancelReview();
              setUndo(null);
              setConflict(false);
              void mutate();
            }}>Reload profile</Button>
          )}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg bg-success-soft px-3 py-2">
          <p>{notice.message}</p>
          {notice.coverage && <p className="mt-1 text-xs tabular-nums">{notice.coverage}</p>}
        </div>
      )}

      {!review && (
        <fieldset disabled={disabled} className="min-w-0 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Approved entries ({data.facts.length})</h3>
            {undo && <Button variant="ghost" size="sm" leadingIcon={<Undo2 aria-hidden className="size-4" />} onClick={() => void save(undo, 'Last change undone.', true)}>Undo last change</Button>}
          </div>
          <div className="mt-2">
            <RoutingSummary facts={data.facts} details={data} />
          </div>
          {!!locations.length && (
            <div className="mt-2">
              <AgentCoverageList areas={locations} editable />
            </div>
          )}
          {data.facts.length > locations.length && (
            <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto">
              {data.facts.map((fact, i) => fact.kind === 'coverage' ? null : (
                <li key={routingFactKey(fact)} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                  <FactSummary fact={fact} mcs={data.mcs} />
                  {entryActions(fact, i)}
                </li>
              ))}
            </ul>
          )}
          {!data.facts.length && <p className="mt-1 text-xs text-foreground-muted">Review and approve entries to add them to this routing profile.</p>}
        </fieldset>
      )}
    </div>
  );
}
