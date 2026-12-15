'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronRight, Lightbulb, RefreshCw, Sparkles } from 'lucide-react';
import useSWR from 'swr';

import { Badge } from '@/components/ui/badge';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, inputFieldClasses } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { PillTabs } from '@/components/ui/pill-tabs';
import { cn } from '@/lib/cn';
import {
  participantSlots,
  responseMentions,
  writtenFeedback,
  type FeedbackResponse,
  type Participant,
  type Willingness,
} from '@/lib/feedback-insights';
import { surveyRoleNames } from '@/lib/survey-invitations';
import type { FeedbackReport } from '@/lib/server/feedback-report';
import type { FeedbackReview } from '@/lib/server/feedback-review';
import { fetcher } from '@/utils/fetcher';
import { formatDateMST, formatDecimal } from '@/utils/formatters';

type Report = FeedbackReport & { aiEnabled: boolean };
type View = 'program' | 'relationships' | 'people' | 'responses';
type OpenSources = (title: string, rows: FeedbackResponse[], description?: ReactNode) => void;
type ViewProps = { data: Report; open: OpenSources };
const filters = {
  days: { '30': 'Last 30 days', '90': 'Last 90 days', '365': 'Last 365 days', all: 'All time' },
  source: { all: 'All respondents', agent: 'Agents', mc: 'MCs', client: 'Clients' },
  network: { all: 'All networks', AHA: 'AHA', AHA_OOS: 'AHA OOS' },
  outcome: { closed: 'Closings', unsuccessful: 'Unsuccessful transactions' },
};
const filterLabels = {
  days: 'Response dates',
  source: 'Respondent',
  network: 'Agent network',
  outcome: 'Outcome',
};
const tabs: { id: View; label: string }[] = [
  { id: 'program', label: 'Program' },
  { id: 'relationships', label: 'Agent & MC pairs' },
  { id: 'people', label: 'Individual NPS' },
  { id: 'responses', label: 'All feedback' },
];

function Filter({
  name,
  value,
  onChange,
}: {
  name: keyof typeof filters;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={filterLabels[name]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(inputFieldClasses, 'w-auto max-w-full pr-6')}
    >
      {Object.entries(filters[name]).map(([option, label]) => (
        <option key={option} value={option}>
          {label}
        </option>
      ))}
    </select>
  );
}

const empty = (
  <EmptyState
    compact
    title="No matching responses"
    description="Try another date range or change the filters."
    className="m-4"
  />
);
const metric =
  'font-semibold text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground';
const limitedContactLabel = 'Little or no contact';
const reportedLimitedContact = (row: FeedbackResponse) =>
  row.agent?.limitedContact || row.otherAgent?.limitedContact;
const intent = (value: Willingness | null) =>
  value === 'yes' ? 'Absolutely' : value === 'no' ? 'No' : value === 'maybe' ? 'Possibly' : '—';
const nps = (value: number | null) => (value === null ? '—' : (value > 0 ? '+' : '') + formatDecimal(value));

function personLabel(person: Participant) {
  const sides = { buy: 'Purchase', sell: 'Sale', both: 'Purchase and sale' };
  return person.side ? person.name + ' · ' + sides[person.side] : person.name;
}

function sources(data: Report, ids: string[]) {
  const wanted = new Set(ids);
  return data.responses.filter((row) => wanted.has(row.id));
}

function Table({ headings, children }: { headings: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="bg-surface-muted/70 text-xs text-foreground-muted">
          <tr>
            {headings.map((heading) => (
              <th scope="col" key={heading} className="whitespace-nowrap px-5 py-3 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr:hover]:bg-surface-muted/50 [&_td]:px-5 [&_td]:py-3">
          {children}
        </tbody>
      </table>
    </div>
  );
}

function ResponseList({ rows }: { rows: FeedbackResponse[] }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(25);
  const search = query.trim().toLowerCase();
  const selected = rows.filter(
    (row) =>
      !search ||
      [
        writtenFeedback(row),
        row.respondent,
        row.agent?.name,
        row.otherAgent?.name,
        row.mc?.name,
        reportedLimitedContact(row) ? limitedContactLabel : undefined,
      ].some((text) => text?.toLowerCase().includes(search)),
  );
  return (
    <>
      {rows.length > 1 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
          <Input
            type="search"
            aria-label="Search responses"
            placeholder="Search names or comments"
            className="max-w-sm"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(25);
            }}
          />
          <span className="text-xs text-foreground-muted">
            {selected.length} of {rows.length}
          </span>
        </div>
      )}
      {selected.length === 0 && empty}
      <ul className="divide-y divide-border">
        {selected.slice(0, limit).map((row) => (
          <li key={row.id} className="space-y-2 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{row.respondent}</strong>
              <Badge>{surveyRoleNames[row.role]}</Badge>
              <span className="text-xs text-foreground-muted">{formatDateMST(row.submittedAt)}</span>
              <Link
                className="ml-auto inline-flex items-center gap-1 text-xs font-medium"
                href={'/referrals/' + row.referralId}
              >
                View referral <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground-muted">
              {participantSlots.map((slot) => {
                const person = row[slot];
                const rating = row[`${slot}Score`];
                if (!person || person.notUsed || (rating == null && !person.skipped)) return null;
                return (
                  <span key={slot}>
                    {personLabel(person)} · {rating == null ? 'Rating skipped' : rating + '/10'}
                  </span>
                );
              })}
              {row.companyScore !== null && (
                <span>American Financing · {row.companyScore}/10 · Historical company survey</span>
              )}
              {row.willingness && (
                <span>
                  {row.role === 'agent'
                    ? 'Would introduce a buyer'
                    : 'Would work with ' + (row.agent?.name ?? 'the agent') + ' again'}{' '}
                  · {intent(row.willingness)}
                </span>
              )}
              {row.otherWillingness && row.otherAgent && (
                <span>
                  Would work with {row.otherAgent.name} again · {intent(row.otherWillingness)}
                </span>
              )}
            </div>
            {participantSlots.map((slot) => {
              const choice = row[`${slot}Feedback`];
              const person = row[slot];
              if (!choice && !person?.limitedContact) return null;
              return (
                <div key={slot}>
                  <p className="text-xs font-semibold text-foreground-muted">
                    {slot === 'mc' ? 'Choosing a lender' : 'Choosing an agent'}
                    {person && ' · ' + personLabel(person)}
                  </p>
                  {person?.limitedContact && <Badge>{limitedContactLabel}</Badge>}
                  {choice && <p className="whitespace-pre-wrap break-words leading-relaxed">{choice}</p>}
                </div>
              );
            })}
            {row.feedback && (
              <div>
                {(row.agentFeedback ||
                  row.otherAgentFeedback ||
                  row.mcFeedback ||
                  reportedLimitedContact(row)) && (
                  <p className="text-xs font-semibold text-foreground-muted">Overall experience</p>
                )}
                <p className="whitespace-pre-wrap break-words leading-relaxed">{row.feedback}</p>
              </div>
            )}
            {!writtenFeedback(row) && !reportedLimitedContact(row) && <p>No written feedback.</p>}
          </li>
        ))}
      </ul>
      {selected.length > limit && (
        <Button variant="secondary" className="m-4" onClick={() => setLimit(limit + 25)}>
          Show more
        </Button>
      )}
    </>
  );
}

function AskFeedback({ data, endpoint, open }: ViewProps & { endpoint: string }) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<FeedbackReview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const prompt =
    'What should we improve or keep doing? Suggest an action plan and a way to measure progress.';
  return (
    <div className="space-y-3 border-t border-border p-5">
      <div className="flex items-center gap-2 font-semibold">
        <Sparkles aria-hidden className="size-4" />
        Ask about feedback
      </div>
      <p className="text-xs text-foreground-muted">
        Asking a question sends excerpts from up to 50 recent comments matching these filters to OpenAI. Check
        the sources before acting.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          setResult(undefined);
          try {
            const response = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ question: question.trim() || prompt }),
            });
            if (!response.ok) throw new Error();
            setResult(await response.json());
          } catch {
            setError('Unable to review feedback right now. Please try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input
          value={question}
          maxLength={500}
          placeholder="What should we improve or keep doing?"
          aria-label="Ask about feedback"
          onChange={(e) => setQuestion(e.target.value)}
          className="min-w-48 flex-1"
        />
        <Button type="submit" loading={busy} disabled={!data.program.written}>
          {question.trim() ? 'Ask AI' : 'Draft action plan'}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {result && (
        <div className="space-y-3 text-sm" aria-live="polite">
          <p className="text-xs text-foreground-muted">{result.sampled} comments reviewed</p>
          {result.findings.length === 0 && <p>There’s too little evidence to answer that question.</p>}
          {result.findings.map((item, index) => (
            <div key={index} className="space-y-1 border-l-2 border-info pl-3">
              <h4 className="font-semibold">{item.theme}</h4>
              <p>{item.observation}</p>
              <p>{item.nextStep}</p>
              <p className="text-foreground-muted">{item.measure}</p>
              <button
                type="button"
                className={metric}
                onClick={() => open(item.theme, sources(data, item.sources))}
              >
                Review sources ({item.sources.length})
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LocalPlan({
  program,
  days,
  review,
}: {
  program: Report['program'];
  days: string;
  review: (name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const issues = program.themes.filter((t) => t.concern > 0).slice(0, 3);
  return (
    <div className="space-y-3 border-b border-border px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-foreground-muted">
          AI review is off. Local rules use keywords in the selected comments.
          {!issues.length && ' No concerns flagged.'}
        </p>
        {issues.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={expanded}
            leadingIcon={<Lightbulb className="size-4" aria-hidden />}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Hide action plan' : 'Draft action plan'}
          </Button>
        )}
      </div>
      {expanded && issues.length > 0 && (
        <section aria-label="Local action plan" className="space-y-3 text-sm">
          <ol className="divide-y divide-border">
            {issues.map((item) => (
              <li key={item.name} className="space-y-1 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button
                    type="button"
                    className={metric}
                    aria-label={'Review ' + item.name + ' sources'}
                    onClick={() => review(item.name)}
                  >
                    {item.name}
                  </button>
                  <Badge>{item.concern === 1 ? 'Isolated' : 'Recurring'}</Badge>
                  <span className="text-xs text-foreground-muted">
                    {item.concern} of {program.written} transactions (
                    {formatDecimal((100 * item.concern) / program.written)}%)
                  </span>
                </div>
                <p>{item.action}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-relaxed text-foreground-muted">
            Verify isolated cases before changing a process. For recurring issues, try one change. Compare
            these rates with the next {days === 'all' ? '90' : days} days using the same filters and only
            transactions with written feedback.
          </p>
        </section>
      )}
    </div>
  );
}

function Program({ data, open, endpoint, days }: ViewProps & { endpoint: string; days: string }) {
  const compare = days !== 'all';
  const { themes, written, previousWritten } = data.program;
  const contactRows = sources(
    data,
    data.people.flatMap((person) => person.limitedContactSources),
  );
  const topic = themes.find((item) => item.concern > 0);
  function review(name: string, tone?: 'praise' | 'concern' | 'review') {
    const rows = data.responses.filter((row) => {
      const tones = responseMentions(row).get(name);
      return tone ? tones?.has(tone) : !!tones;
    });
    const suggestion = themes.find((theme) => theme.name === name)?.action;
    open(name, rows, tone === 'concern' ? suggestion : undefined);
  }
  return (
    <>
      <CardHeader>
        <CardTitle>Program themes</CardTitle>
        <CardDescription>
          Keyword matches across {written} transactions with comments
          {compare ? ' and ' + previousWritten + ' in the previous period' : ''}. Each transaction counts once
          per theme and tone.
        </CardDescription>
      </CardHeader>
      {contactRows.length > 0 && (
        <div className="border-b border-border px-5 py-3 text-sm">
          <button type="button" className={metric} onClick={() => open(limitedContactLabel, contactRows)}>
            Little or no contact with an agent · {contactRows.length}{' '}
            {contactRows.length === 1 ? 'response' : 'responses'}
          </button>
        </div>
      )}
      {!data.aiEnabled && (
        <LocalPlan program={data.program} days={days} review={(name) => review(name, 'concern')} />
      )}
      {data.aiEnabled && topic && (
        <div className="flex items-start gap-3 border-b border-border px-5 py-4 text-sm">
          <Lightbulb className="mt-0.5 size-5 shrink-0 text-foreground-muted" aria-hidden />
          <div className="flex-1 space-y-1">
            <button type="button" className={metric} onClick={() => review(topic.name, 'concern')}>
              {topic.name} · {topic.concern} of {written} flagged
            </button>
            <p>{topic.action} Compare the share of transactions mentioning this concern next period.</p>
          </div>
        </div>
      )}
      {themes.length ? (
        <Table
          headings={[
            'Theme',
            'Praise',
            'Concerns',
            'Needs review',
            ...(compare ? ['Concern rate change'] : []),
          ]}
        >
          {themes.map((item) => (
            <tr key={item.name}>
              <td>
                <button
                  type="button"
                  className="text-left font-medium hover:underline disabled:no-underline"
                  disabled={!(item.concern + item.praise + item.review)}
                  onClick={() => review(item.name)}
                >
                  {item.name}
                </button>
              </td>
              {(['praise', 'concern', 'review'] as const).map((tone) => (
                <td key={tone}>
                  {item[tone] ? (
                    <button
                      type="button"
                      className={cn(
                        metric,
                        tone === 'concern' && 'text-danger',
                        tone === 'praise' && 'text-success',
                      )}
                      aria-label={item.name + ' ' + tone + ' ' + item[tone]}
                      onClick={() => review(item.name, tone)}
                    >
                      {item[tone]}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              ))}
              {compare && (
                <td className="whitespace-nowrap">
                  {item.change === null ? '—' : (item.change > 0 ? '+' : '') + item.change + ' pts'}
                  {previousWritten > 0 && (
                    <span className="ml-2 text-xs text-foreground-muted">
                      Previously {item.previousConcern}/{previousWritten}
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </Table>
      ) : (
        <EmptyState
          className="m-4"
          compact
          title="No written comments yet"
          description="Submitted ratings are available under All feedback."
        />
      )}
      {data.aiEnabled && <AskFeedback data={data} open={open} endpoint={endpoint} />}
    </>
  );
}

function People({ data, open, personId }: ViewProps & { personId: string | null }) {
  const people = data.people.filter((item) => !personId || item.id === personId);
  return (
    <>
      <CardHeader>
        <CardTitle>Individual NPS</CardTitle>
        <CardDescription>
          Client NPS contributes 70% and partner NPS 30%. If only one group has rated someone, its score
          stands alone. Partner ratings include feedback between agents. Skipped ratings and feedback about
          choosing another provider have no effect on NPS.
        </CardDescription>
      </CardHeader>
      {people.length ? (
        <Table headings={['Name', 'Client NPS', 'Partner NPS', 'Overall NPS', 'Ratings', 'Feedback']}>
          {people.map((item) => (
            <tr key={item.role + item.id}>
              <td>
                <Link
                  className="font-semibold"
                  href={(item.role === 'mc' ? '/lenders/' : '/agents/') + item.id}
                >
                  {item.name}
                </Link>
                <div className="text-xs text-foreground-muted">{surveyRoleNames[item.role]}</div>
              </td>
              {(['client', 'partner', 'overall'] as const).map((key) => (
                <td key={key}>
                  {item[key] !== null ? (
                    <button
                      type="button"
                      className={metric}
                      aria-label={item.name + ' ' + key + ' NPS ' + nps(item[key])}
                      onClick={() => {
                        const rows = sources(data, item.sources).filter(
                          (row) => key === 'overall' || (key === 'client') === (row.role === 'client'),
                        );
                        open(item.name + ' · ' + key + ' ratings', rows);
                      }}
                    >
                      {nps(item[key])}
                      {key !== 'overall' && (
                        <span className="ml-1 text-xs font-normal text-foreground-muted">
                          ({key === 'client' ? item.clientCount : item.partnerCount})
                        </span>
                      )}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              ))}
              <td>{item.sources.length}</td>
              <td>
                {item.feedbackSources.length > 0 && (
                  <button
                    type="button"
                    className={cn(metric, 'block whitespace-nowrap')}
                    aria-label={'View comments for ' + item.name}
                    onClick={() => open(item.name + ' · Comments', sources(data, item.feedbackSources))}
                  >
                    {item.feedbackSources.length} {item.feedbackSources.length === 1 ? 'comment' : 'comments'}
                  </button>
                )}
                {item.limitedContactSources.length > 0 && (
                  <button
                    type="button"
                    className={cn(metric, 'block whitespace-nowrap')}
                    aria-label={limitedContactLabel + ' with ' + item.name}
                    onClick={() =>
                      open(item.name + ' · ' + limitedContactLabel, sources(data, item.limitedContactSources))
                    }
                  >
                    {limitedContactLabel} · {item.limitedContactSources.length}
                  </button>
                )}
                {!item.feedbackSources.length && !item.limitedContactSources.length && '—'}
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        empty
      )}
    </>
  );
}

function Relationships({ data, open }: ViewProps) {
  return (
    <>
      <CardHeader>
        <CardTitle>Agent & MC pairs</CardTitle>
        <CardDescription>
          Reach out when both partners average at least 9/10, both last answered “Absolutely” and the agent
          has yet to introduce a buyer. Introductions show all-time counts assigned to that MC and to AFC
          overall.
        </CardDescription>
      </CardHeader>
      {data.relationships.length ? (
        <Table
          headings={[
            'Agent & MC',
            'Surveyed deals',
            'Agent rates MC',
            'MC rates agent',
            'Introductions',
            'Next step',
          ]}
        >
          {data.relationships.map((pair) => {
            const name = pair.agent.name + ' & ' + pair.mc.name;
            const show = () =>
              open(
                name,
                sources(data, pair.sources),
                <>
                  <span className="block">Would introduce a buyer · {intent(pair.agentIntent)}</span>
                  <span className="block">Would work together again · {intent(pair.mcIntent)}</span>
                  <span className="mt-1 block">
                    Client NPS for this pair · Agent {nps(pair.clientNpsForAgent)} · MC{' '}
                    {nps(pair.clientNpsForMc)}
                  </span>
                  <span className="mt-2 flex gap-3 text-xs font-semibold">
                    <Link href={'/agents/' + pair.agent.id}>Agent profile</Link>
                    <Link href={'/lenders/' + pair.mc.id}>MC profile</Link>
                  </span>
                </>,
              );
            return (
              <tr key={pair.agent.id + pair.mc.id}>
                <td>
                  <button type="button" className="text-left hover:underline" onClick={show}>
                    <span className="block font-semibold">{pair.agent.name}</span>
                    <span className="text-xs text-foreground-muted">{pair.mc.name}</span>
                  </button>
                </td>
                <td>{pair.deals}</td>
                <td>
                  {formatDecimal(pair.fromAgent)}
                  {pair.agentCount > 0 && (
                    <span className="ml-1 text-xs text-foreground-muted">({pair.agentCount})</span>
                  )}
                </td>
                <td>
                  {formatDecimal(pair.fromMc)}
                  {pair.mcCount > 0 && (
                    <span className="ml-1 text-xs text-foreground-muted">({pair.mcCount})</span>
                  )}
                </td>
                <td>
                  {pair.paired} of {pair.total}
                </td>
                <td>
                  <button type="button" className="inline-flex items-center gap-1" onClick={show}>
                    <Badge
                      variant={
                        pair.status === 'Reach out'
                          ? 'success'
                          : pair.status === 'Review feedback'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {pair.status}
                    </Badge>
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                </td>
              </tr>
            );
          })}
        </Table>
      ) : (
        empty
      )}
    </>
  );
}

export function FeedbackDashboard() {
  const params = useSearchParams();
  // Same-path navigation keeps client state unless the selected report is keyed by the URL.
  return <FeedbackView key={params.toString()} params={params} />;
}

function FeedbackView({ params }: { params: ReturnType<typeof useSearchParams> }) {
  const agentId = params.get('agentId'),
    mcId = params.get('mcId'),
    referralId = params.get('referralId');
  const personId = agentId || mcId;
  const scoped = personId || referralId;
  const [days, setDays] = useState(scoped ? 'all' : '90');
  const [source, setSource] = useState('all');
  const [network, setNetwork] = useState('all');
  const [outcome, setOutcome] = useState(
    params.get('outcome') === 'unsuccessful' ? 'unsuccessful' : 'closed',
  );
  const [tab, setTab] = useState<View>(
    referralId
      ? 'responses'
      : params.get('view') === 'relationships'
        ? 'relationships'
        : personId
          ? 'people'
          : 'program',
  );
  const [sourceList, setSourceList] = useState<{
    title: string;
    rows: FeedbackResponse[];
    description?: ReactNode;
  }>();
  const open: OpenSources = (title, rows, description) => setSourceList({ title, rows, description });
  const unsuccessful = outcome === 'unsuccessful';
  const available = unsuccessful ? tabs.filter((t) => t.id === 'program' || t.id === 'responses') : tabs;
  const active = available.some((t) => t.id === tab) ? tab : 'responses';
  const query = new URLSearchParams({ days, source, network, outcome });
  if (agentId) query.set('agentId', agentId);
  if (mcId) query.set('mcId', mcId);
  if (referralId) query.set('referralId', referralId);
  const endpoint = '/api/admin/feedback?' + query;
  const { data, error, mutate, isValidating } = useSWR<Report>(endpoint, fetcher, {
    shouldRetryOnError: false,
  });
  const first = data?.responses[0];
  const name = agentId
    ? [first?.agent, first?.otherAgent].find((person) => person?.id === agentId)?.name
    : mcId
      ? first?.mc?.name
      : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Feedback & Insights"
        eyebrow="Admin only"
        description={
          name ||
          (referralId
            ? 'Feedback for this referral'
            : 'Review survey responses and find opportunities to improve the referral experience.')
        }
        actions={
          <>
            {scoped && (
              <Link href="/feedback" className="text-sm">
                All referrals
              </Link>
            )}
            <Link href="/referrals?surveyStatus=eligible" className={buttonClasses({ variant: 'secondary' })}>
              Survey coverage
            </Link>
            <Button
              variant="secondary"
              loading={isValidating}
              leadingIcon={<RefreshCw className="size-4" aria-hidden />}
              onClick={() => mutate()}
            >
              Refresh
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Filter name="outcome" value={outcome} onChange={setOutcome} />
        <Filter name="days" value={days} onChange={setDays} />
        <Filter name="source" value={source} onChange={setSource} />
        <Filter name="network" value={network} onChange={setNetwork} />
      </div>
      <PillTabs
        tabs={available}
        activeTab={active}
        onTabChange={setTab}
        ariaLabel="Feedback views"
        idPrefix="feedback"
      />
      {error ? (
        <EmptyState
          title="Couldn’t load feedback."
          action={
            <Button variant="secondary" onClick={() => mutate()}>
              Try again
            </Button>
          }
        />
      ) : !data ? (
        <p role="status" className="text-sm text-foreground-muted">
          Loading feedback…
        </p>
      ) : (
        <Card
          role="tabpanel"
          id={'feedback-panel-' + active}
          aria-labelledby={'feedback-' + active}
          key={endpoint}
        >
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-border px-5 py-3 text-xs text-foreground-muted">
            <span>
              <strong className="text-foreground">{data.responses.length}</strong> responses received
            </span>
            <span>
              <strong className="text-foreground">{data.responses.filter(writtenFeedback).length}</strong>{' '}
              responses with comments
            </span>
            <span>
              {data.returned} of {data.sent} invitations sent in this period completed
              {data.sent ? ' (' + Math.round((100 * data.returned) / data.sent) + '%)' : ''}
            </span>
          </div>
          {active === 'program' && <Program data={data} open={open} endpoint={endpoint} days={days} />}
          {active === 'relationships' && <Relationships data={data} open={open} />}
          {active === 'people' && <People data={data} open={open} personId={personId} />}
          {active === 'responses' && <ResponseList rows={data.responses} />}
        </Card>
      )}
      {sourceList && (
        <Modal
          isOpen
          onClose={() => setSourceList(undefined)}
          size="lg"
          title={sourceList.title}
          description={sourceList.description}
          eyebrow="Original responses"
        >
          <ResponseList rows={sourceList.rows} />
        </Modal>
      )}
    </div>
  );
}
