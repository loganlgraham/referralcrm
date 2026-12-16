'use client';

import { useRef, useState } from 'react';
import { CalendarDays, Eye, Mail } from 'lucide-react';
import { toast } from 'sonner';
import useSWR from 'swr';
import { Button } from '@/components/ui/button';
import { FieldGroup, FieldLabel, selectFieldClasses } from '@/components/ui/field-group';
import { Input } from '@/components/ui/input';
import type { McReportRecipient, McReportResult, McReportSchedule } from '@/lib/mc-referral-report';
import { formatDateTimeMST } from '@/utils/formatters';

type Settings = { mcs: McReportRecipient[]; schedules: McReportSchedule[] };
type Cadence = McReportSchedule['cadence'] | 'one-time';
type Preview = { mcId: string; html: string; subject: string; empty: boolean };
type Action = 'preview' | 'save' | 'send' | 'toggle' | 'delete';

const endpoint = '/api/admin/mc-referral-reports';
const title = 'MC referral updates';
const cadenceLabels: Record<Cadence, string> = {
  weekly: 'Weekly · Mondays at 7 AM MT',
  daily: 'Daily at 7 AM MT',
  monthly: 'Monthly · 1st at 7 AM MT',
  'one-time': 'Send once'
};

async function loadSettings(): Promise<Settings | null> {
  const response = await fetch(endpoint, { cache: 'no-store' });
  if (response.status === 403) return null;
  if (!response.ok) throw new Error('Could not load MC referral updates.');
  return response.json();
}

async function request(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object) {
  const response = await fetch(endpoint + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(await response.text() || 'Could not complete this request.');
  return response;
}

function describeResult(result: McReportResult) {
  return `${result.sent} sent · ${result.skipped} skipped · ${result.failed} failed`;
}

function RecipientPicker({ mcs, ids, onChange }: {
  mcs: McReportRecipient[];
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const shown = mcs.filter((mc) => `${mc.name} ${mc.email}`.toLowerCase().includes(query));
  const selected = new Set(ids);
  return (
    <div className="min-w-0 space-y-2">
      <FieldLabel label="Mortgage consultants" hint={`${selected.size} selected`} />
      <Input type="search" aria-label="Search MCs" placeholder="Search by name or email" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border" role="group" aria-label="MC recipients">
        {shown.map((mc) => (
          <label key={mc.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-muted">
            <input
              type="checkbox"
              className="h-4 w-4 shrink-0 rounded border-border-strong accent-primary"
              checked={selected.has(mc.id)}
              onChange={(event) => onChange(event.target.checked ? [...ids, mc.id] : ids.filter((id) => id !== mc.id))}
            />
            <span className="min-w-0 break-words">
              <span className="block text-sm font-medium text-foreground">{mc.name}</span>
              <span className="block text-xs text-foreground-muted">{mc.email}</span>
            </span>
          </label>
        ))}
        {!shown.length && <p className="p-4 text-sm text-foreground-muted">{mcs.length ? 'No matching MCs.' : 'No active MCs with an email address.'}</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-1">
        <Button size="sm" variant="secondary" disabled={shown.every((mc) => selected.has(mc.id))}
          onClick={() => onChange([...ids, ...shown.filter((mc) => !selected.has(mc.id)).map((mc) => mc.id)])}>
          {query ? 'Select all matches' : 'Select all MCs'}
        </Button>
        <Button size="sm" variant="ghost" disabled={!ids.length} onClick={() => onChange([])}>Clear selection</Button>
      </div>
    </div>
  );
}

export function McReferralReportBuilder() {
  const { data, error, mutate } = useSWR(endpoint, loadSettings, { revalidateOnFocus: false, shouldRetryOnError: false });
  const [ids, setIds] = useState<string[]>([]);
  const [cadence, setCadence] = useState<Cadence>('weekly');
  const [name, setName] = useState('');
  const [includeMetrics, setIncludeMetrics] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [sendStatus, setSendStatus] = useState('');
  const builder = useRef<HTMLDivElement>(null);

  if (data === null) return null;
  if (!data || error) {
    return (
      <FieldGroup title={title}>
        {error ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-danger">
            Unable to load MC referral updates.
            <Button size="sm" variant="secondary" onClick={() => void mutate()}>Try again</Button>
          </div>
        ) : <p className="text-sm text-foreground-muted">Loading MCs and schedules…</p>}
      </FieldGroup>
    );
  }

  const { mcs, schedules } = data;
  const byId = new Map(mcs.map((mc) => [mc.id, mc]));
  const activeIds = ids.filter((id) => byId.has(id));
  const unavailable = ids.filter((id) => !byId.has(id));
  const previewMc = byId.get(activeIds.includes(previewId) ? previewId : activeIds[0]);
  const editing = schedules.find((schedule) => schedule.id === editingId);
  const once = cadence === 'one-time';
  const recipientCount = `${activeIds.length} MC${activeIds.length === 1 ? '' : 's'}`;

  function edit(schedule?: McReportSchedule) {
    setEditingId(schedule?.id ?? null);
    setCadence(schedule?.cadence ?? 'weekly');
    setName(schedule?.name ?? '');
    setIncludeMetrics(schedule?.includeMetrics ?? true);
    setIds(schedule?.mcIds ?? []);
    setPreviewId('');
    setPreview(null);
    setSendStatus('');
    if (schedule) builder.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function run(action: Action, job: () => Promise<void>) {
    setBusy(action);
    try {
      await job();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to complete this action.');
      await mutate();
    } finally {
      setBusy(null);
    }
  }

  async function showPreview() {
    if (!previewMc) return;
    setPreview(null);
    const response = await request('/preview', 'POST', {
      mcId: previewMc.id, cadence, includeMetrics, scheduleId: editingId ?? undefined
    });
    setPreview({ ...await response.json(), mcId: previewMc.id });
  }

  async function sendOnce() {
    if (!window.confirm(`Send individual referral updates to ${recipientCount} now?`)) return;
    const result = { sent: 0, skipped: 0, failed: 0 };
    const batchSize = 5;
    for (let i = 0; i < ids.length; i += batchSize) {
      const mcIds = ids.slice(i, i + batchSize);
      setSendStatus(`Sending updates… ${i} of ${ids.length} processed`);
      try {
        const response = await request('/send', 'POST', { mcIds, includeMetrics });
        const batch: McReportResult = await response.json();
        result.sent += batch.sent;
        result.skipped += batch.skipped;
        result.failed += batch.failed;
      } catch (err) {
        setSendStatus(`${describeResult(result)}. Could not confirm delivery for ${mcIds.length} MC${mcIds.length === 1 ? '' : 's'}. ${ids.length - i - mcIds.length} left unsent.`);
        throw err;
      }
    }
    const status = describeResult(result);
    setSendStatus(status);
    if (result.failed) toast.error(status);
    else toast.success(status);
  }

  async function save() {
    await request(editingId ? `/${editingId}` : '', editingId ? 'PATCH' : 'POST', {
      name: name.trim(), mcIds: ids, includeMetrics, cadence
    });
    toast.success(editingId ? 'MC schedule updated.' : 'MC schedule saved.');
    edit();
    await mutate();
  }

  async function changeSchedule(schedule: McReportSchedule, remove: boolean) {
    if (remove && !window.confirm(`Delete schedule “${schedule.name}”?`)) return;
    await request(`/${schedule.id}`, remove ? 'DELETE' : 'PATCH', remove ? undefined : { enabled: !schedule.enabled });
    if (remove && editingId === schedule.id) edit();
    await mutate();
  }

  return (
    <div ref={builder} className="scroll-mt-24" role="region" aria-label={title}>
      <FieldGroup
        title={title}
        description="Each MC gets a separate email with recent activity first, followed by a shorter list of unchanged referrals. Updates exclude notes hidden from the MC and deals with outside lenders."
      >
        <fieldset className="min-w-0 space-y-4" disabled={busy !== null}>
          {editingId && (
            <div className="text-info-on-soft flex flex-wrap items-center justify-between gap-2 rounded-lg bg-info-soft px-3 py-2 text-sm">
              {editing ? (
                <p>Editing <strong>{editing.name}</strong>. {!editing.enabled && 'This schedule will stay paused.'}</p>
              ) : <p role="alert">This schedule has been removed.</p>}
              <Button variant="ghost" size="sm" onClick={() => edit()}>Cancel editing</Button>
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="min-w-0">
              <RecipientPicker key={editingId} mcs={mcs} ids={activeIds} onChange={(next) => {
                if (!next.includes(previewId)) setPreviewId('');
                setPreview(null);
                setIds([...next, ...unavailable]);
                setSendStatus('');
              }} />
              {unavailable.length > 0 && (
                <p role="alert" className="mt-2 text-sm text-danger">
                  {unavailable.length} saved recipient{unavailable.length > 1 ? 's are' : ' is'} no longer available.{' '}
                  <button type="button" className="underline" onClick={() => setIds(activeIds)}>Remove unavailable MCs</button>
                </p>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              <label className="block space-y-1.5">
                <FieldLabel label="Delivery" />
                <select className={selectFieldClasses} aria-label="MC update delivery" value={cadence} onChange={(event) => {
                  setCadence(event.target.value as Cadence);
                  setPreview(null);
                  setSendStatus('');
                }}>
                  {Object.entries(cadenceLabels).map(([value, label]) =>
                    value !== 'one-time' || !editingId ? <option value={value} key={value}>{label}</option> : null
                  )}
                </select>
              </label>
              {!once && <label className="block space-y-1.5">
                <FieldLabel label="Schedule name" hint="Optional" />
                <Input maxLength={160} value={name} onChange={(event) => setName(event.target.value)} placeholder="MC referral updates" />
              </label>}
              <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded accent-primary" checked={includeMetrics}
                  onChange={(event) => { setIncludeMetrics(event.target.checked); setPreview(null); setSendStatus(''); }} />
                <span>{cadence === 'monthly' ? 'Include last month’s performance' : 'Include month-to-date performance'}
                  <span className="mt-1 block text-xs text-foreground-muted">New referrals, new contracts and closings for each MC.</span>
                </span>
              </label>
              <div className="space-y-1.5 border-t border-border pt-3">
                <label className="block text-sm font-medium text-foreground" htmlFor="mc-update-preview">Preview for</label>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] md:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto]">
                  <select id="mc-update-preview" className={`${selectFieldClasses} min-w-0`} disabled={!previewMc}
                    value={previewMc?.id ?? ''} onChange={(event) => { setPreviewId(event.target.value); setPreview(null); }}>
                    {!previewMc && <option value="">Select an MC first</option>}
                    {activeIds.map((id) => <option key={id} value={id}>{byId.get(id)?.name} ({byId.get(id)?.email})</option>)}
                  </select>
                  <Button variant="secondary" disabled={!previewMc} leadingIcon={<Eye className="h-4 w-4" aria-hidden />}
                    loading={busy === 'preview'} onClick={() => void run('preview', showPreview)}>
                    {busy === 'preview' ? 'Building…' : 'Preview email'}
                  </Button>
                </div>
                <p className="text-xs text-foreground-muted">Preview with current data without sending an email.</p>
              </div>
            </div>
          </div>
          {preview && previewMc && preview.mcId === previewMc.id && (
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted px-4 py-3">
                <div className="min-w-0 break-words">
                  <h4 className="text-sm font-semibold text-foreground">{preview.subject}</h4>
                  <p className="text-xs text-foreground-muted">{previewMc.name} · {previewMc.email}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>Close preview</Button>
              </div>
              {preview.empty ? <p role="status" className="p-4 text-sm text-foreground-muted">Nothing to report for this MC. Referrio would skip this email.</p> :
                <iframe srcDoc={preview.html} title={`MC email preview for ${previewMc.name}`} sandbox="" className="block h-[640px] w-full bg-white" />}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="text-sm text-foreground">
              <p>{recipientCount} selected · {cadenceLabels[cadence]}</p>
              <p className="mt-1 text-xs text-foreground-muted">MCs with nothing to report are skipped.</p>
              {sendStatus && <p role="status" className="mt-1 text-xs font-medium">{sendStatus}</p>}
            </div>
            <Button disabled={!ids.length || unavailable.length > 0 || (editingId !== null && !editing)} loading={busy === 'send' || busy === 'save'}
              leadingIcon={once ? <Mail className="h-4 w-4" aria-hidden /> : <CalendarDays className="h-4 w-4" aria-hidden />}
              onClick={() => void (once ? run('send', sendOnce) : run('save', save))}>
              {once ? 'Send updates now' : editingId ? 'Save schedule changes' : 'Save schedule'}
            </Button>
          </div>
          {schedules.length > 0 && (
            <div className="border-t border-border pt-4">
              <h4 className="text-sm font-semibold text-foreground">Saved MC schedules</h4>
              <ul className="divide-y divide-border">
                {schedules.map((schedule) => (
                  <li key={schedule.id} className="flex flex-wrap items-start justify-between gap-3 py-3 last:pb-0">
                    <div className="min-w-0 flex-1 space-y-1 break-words text-xs text-foreground-muted">
                      <p className="text-sm font-medium text-foreground">{schedule.name}{!schedule.enabled && ' · Paused'}</p>
                      <p>{cadenceLabels[schedule.cadence]}{schedule.includeMetrics && (
                        schedule.cadence === 'monthly' ? ' · Last month’s performance' : ' · Month-to-date performance'
                      )}</p>
                      <p>{schedule.mcIds.map((id) => byId.get(id)?.name ?? 'Unavailable MC').join(', ')}</p>
                      {schedule.enabled && <p>Next delivery {formatDateTimeMST(schedule.nextRunAt)}</p>}
                      {schedule.lastRunAt && <p>Last run {formatDateTimeMST(schedule.lastRunAt)}{schedule.lastResult && ` · ${describeResult(schedule.lastResult)}`}</p>}
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="secondary" onClick={() => edit(schedule)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => void run('toggle', () => changeSchedule(schedule, false))}>{schedule.enabled ? 'Pause' : 'Resume'}</Button>
                      <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger"
                        onClick={() => void run('delete', () => changeSchedule(schedule, true))}>Delete</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </fieldset>
      </FieldGroup>
    </div>
  );
}
