'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, Download, Eye, GripVertical, Mail, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FieldGroup, FieldLabel, selectFieldClasses } from '@/components/ui/field-group';
import { Input, Textarea } from '@/components/ui/input';
import { useReportSectionOrder } from '@/components/forms/use-report-section-order';
import {
  DASHBOARD_REPORT_METRICS,
  DASHBOARD_REPORT_TIMEFRAMES,
  type DashboardReportMetricId,
  type DashboardReportTimeframe,
  type MetricReportSettings,
  type NetworkFilter
} from '@/lib/dashboard-report-config';

type Cadence = 'one-time' | 'daily' | 'weekly' | 'monthly';
type MetricSettings = Partial<Record<DashboardReportMetricId, MetricReportSettings>>;

type ReportConfig = {
  reportName: string;
  reportTimeframe: DashboardReportTimeframe;
  customStartDate: string;
  customEndDate: string;
  metrics: DashboardReportMetricId[];
  metricSettings: MetricSettings;
  upcomingClosingDays: number;
  recipients: string;
  network: NetworkFilter;
  attachCsv: boolean;
};

type ReportPreset = { name: string; config: ReportConfig };

type ScheduledReportSummary = {
  id: string;
  name: string;
  reportName: string;
  reportTimeframe: DashboardReportTimeframe;
  customStartDate?: string | null;
  customEndDate?: string | null;
  metrics: DashboardReportMetricId[];
  metricSettings?: MetricSettings;
  upcomingClosingDays?: number;
  network: NetworkFilter;
  recipients: string[];
  cadence: Exclude<Cadence, 'one-time'>;
  attachCsv: boolean;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
};

const METRIC_DESCRIPTIONS: Record<DashboardReportMetricId, string> = {
  closeRate: 'Closed deals using the assigned agent compared with referrals received, by AHA OOS, AHA, and AGIT.',
  preApprovals: 'Transfers by mortgage consultant and referral channel: AHA, AHA OOS, AGIT.',
  contracts: 'Latest buyer contracts by channel and whether they used the assigned agent only, AFC only, or both. Unknown choices are listed separately.',
  overduePayments: 'Deals closed at least 7 days ago with any unpaid balance, days since closing, and deal links.',
  upcomingClosings: 'Expected closings with agent designation and links to the deal and referral.',
  summary: 'Referral totals, close rate, contracts, and revenue in one overview.',
  revenue: 'Revenue over time for the period you choose.',
  deals: 'Closed deals, active pipeline, and contracts.',
  funnel: 'Referral progression through each stage, with a breakdown of lost reasons.',
  attachRate: 'AFC and assigned-agent participation.',
  geography: 'Referral fee revenue by state.',
  network: 'Referral counts by AHA, AHA OOS, AGIT, and Unpaired.',
  termination: 'Terminated deals with termination reasons, lost referral fees, and deal links.'
};

const METRIC_NAMES = new Map(DASHBOARD_REPORT_METRICS.map((metric) => [metric.id, metric.label]));
const METRIC_IDS = new Set<string>(DASHBOARD_REPORT_METRICS.map((metric) => metric.id));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRESET_KEY = 'dashboard-report-presets';

function newReportConfig(): ReportConfig {
  return {
    reportName: 'Weekly performance & follow-up',
    reportTimeframe: 'Last week',
    customStartDate: '',
    customEndDate: '',
    metrics: ['closeRate', 'preApprovals', 'contracts', 'overduePayments', 'upcomingClosings'],
    metricSettings: { closeRate: { timeframe: 'Year to date' } },
    upcomingClosingDays: 7,
    recipients: '',
    network: 'ALL',
    attachCsv: false
  };
}

function parseRecipients(raw: string): string[] {
  return Array.from(new Set(raw.split(/[,;\n]/).map((email) => email.trim()).filter(Boolean)));
}

function describeCadence(cadence: Exclude<Cadence, 'one-time'>): string {
  switch (cadence) {
    case 'daily': return 'Daily, 7am MT';
    case 'weekly': return 'Mondays, 7am MT';
    case 'monthly': return '1st of each month, 7am MT';
  }
}

function formatRunAt(value: string | null): string {
  if (!value) return 'Not sent yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    timeZone: 'America/Denver', dateStyle: 'medium', timeStyle: 'short'
  });
}

function timeframeLabel(value: DashboardReportTimeframe): string {
  return value === 'All' ? 'All time' : value === 'Custom export window' ? 'Custom dates' : value;
}

function isOperationalMetric(metric: DashboardReportMetricId): boolean {
  return metric === 'overduePayments' || metric === 'upcomingClosings';
}

function normalizePreset(value: unknown): ReportPreset | null {
  if (!value || typeof value !== 'object') return null;
  const preset = value as { name?: unknown; config?: Partial<ReportConfig> };
  const raw = preset.config;
  if (typeof preset.name !== 'string' || !raw || !Array.isArray(raw.metrics)) return null;
  return {
    name: preset.name,
    config: {
      ...newReportConfig(),
      ...raw,
      metrics: raw.metrics.filter((metric) => METRIC_IDS.has(metric)),
      reportTimeframe: DASHBOARD_REPORT_TIMEFRAMES.includes(raw.reportTimeframe as DashboardReportTimeframe)
        ? raw.reportTimeframe as DashboardReportTimeframe : 'This month',
      customStartDate: raw.customStartDate ?? '',
      customEndDate: raw.customEndDate ?? '',
      metricSettings: raw.metricSettings ?? {},
      upcomingClosingDays: raw.upcomingClosingDays ?? 7,
      recipients: typeof raw.recipients === 'string' ? raw.recipients : ''
    }
  };
}

export function DashboardReportBuilder() {
  const [config, setConfig] = useState<ReportConfig>(newReportConfig);
  const [cadence, setCadence] = useState<Cadence>('one-time');
  const [scheduleName, setScheduleName] = useState('');
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [editingScheduleEnabled, setEditingScheduleEnabled] = useState(true);
  const [schedules, setSchedules] = useState<ScheduledReportSummary[]>([]);
  const [schedulesLoading, setSchedulesLoading] = useState(true);
  const [schedulesError, setSchedulesError] = useState(false);
  const [pendingScheduleId, setPendingScheduleId] = useState<string | null>(null);
  const [presets, setPresets] = useState<ReportPreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [selectedPreset, setSelectedPreset] = useState('');
  const [busyAction, setBusyAction] = useState<'preview' | 'csv' | 'send' | 'schedule' | null>(null);
  const [preview, setPreview] = useState<{ html: string; windowLabel: string; fingerprint: string } | null>(null);
  const builderRef = useRef<HTMLDivElement>(null);
  const reorderHintId = useId();
  const setSectionOrder = useCallback((metrics: DashboardReportMetricId[]) => {
    setConfig((current) => ({ ...current, metrics }));
  }, []);
  const { rowRefs, drag, announcement, startDrag, moveWithKeyboard } = useReportSectionOrder(config.metrics, setSectionOrder);

  const recipients = parseRecipients(config.recipients);
  const invalidRecipients = recipients.filter((email) => !EMAIL_REGEX.test(email));
  const { recipients: _recipientInput, attachCsv: _attachCsv, ...reportChoices } = config;
  const reportPayload = {
    ...reportChoices,
    metricSettings: Object.fromEntries(Object.entries(config.metricSettings).filter(([metric]) => config.metrics.includes(metric as DashboardReportMetricId))),
    upcomingClosingDays: config.metrics.includes('upcomingClosings') ? config.upcomingClosingDays : undefined
  };
  const reportFingerprint = JSON.stringify(reportPayload);
  const previewIsCurrent = preview?.fingerprint === reportFingerprint;
  const availableMetrics = DASHBOARD_REPORT_METRICS.filter((metric) => !config.metrics.includes(metric.id));
  const usesDefaultDates = config.metrics.some((metric) => !isOperationalMetric(metric) && !config.metricSettings[metric]);
  const defaultDatesAreCustom = usesDefaultDates && config.reportTimeframe === 'Custom export window';

  const updateConfig = (changes: Partial<ReportConfig>) => {
    setConfig((current) => ({ ...current, ...changes }));
  };

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(PRESET_KEY) ?? '[]');
      setPresets(Array.isArray(saved) ? saved.map(normalizePreset).filter((preset): preset is ReportPreset => preset !== null) : []);
    } catch {
      setPresets([]);
    }
  }, []);

  const refreshSchedules = useCallback(async () => {
    setSchedulesLoading(true);
    setSchedulesError(false);
    try {
      const response = await fetch('/api/admin/scheduled-reports');
      if (!response.ok) throw new Error('Unable to load saved schedules.');
      const data = await response.json() as { schedules: ScheduledReportSummary[] };
      setSchedules(data.schedules ?? []);
    } catch {
      setSchedulesError(true);
    } finally {
      setSchedulesLoading(false);
    }
  }, []);

  useEffect(() => { void refreshSchedules(); }, [refreshSchedules]);

  const updateMetricSettings = (metric: DashboardReportMetricId, settings: MetricReportSettings | undefined) => {
    setConfig((current) => {
      const metricSettings = { ...current.metricSettings };
      if (settings) metricSettings[metric] = settings;
      else delete metricSettings[metric];
      return { ...current, metricSettings };
    });
  };

  const validateReport = (requireRecipients: boolean): boolean => {
    if (config.metrics.length === 0) {
      toast.error('Add at least one section to your report.');
      return false;
    }
    for (const metric of config.metrics) {
      if (isOperationalMetric(metric)) continue;
      const settings = config.metricSettings[metric] ?? {
        timeframe: config.reportTimeframe,
        customStartDate: config.customStartDate,
        customEndDate: config.customEndDate
      };
      if (settings.timeframe === 'Custom export window') {
        if (!settings.customStartDate || !settings.customEndDate || settings.customStartDate > settings.customEndDate) {
          toast.error(`Choose a valid start and end date for ${METRIC_NAMES.get(metric)?.toLowerCase()}.`);
          return false;
        }
      }
    }
    if (config.metrics.includes('upcomingClosings') && (!Number.isInteger(config.upcomingClosingDays) || config.upcomingClosingDays < 1 || config.upcomingClosingDays > 90)) {
      toast.error('Choose an upcoming closing window from 1 to 90 days.');
      return false;
    }
    if (requireRecipients && recipients.length === 0) {
      toast.error('Add at least one recipient email.');
      return false;
    }
    if (requireRecipients && invalidRecipients.length > 0) {
      toast.error(`Fix invalid email(s): ${invalidRecipients.join(', ')}`);
      return false;
    }
    return true;
  };

  const handlePreview = async () => {
    if (!validateReport(false)) return;
    setBusyAction('preview');
    try {
      const response = await fetch('/api/admin/dashboard-report/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reportPayload)
      });
      if (!response.ok) throw new Error(await response.text() || 'Unable to preview this report.');
      const result = await response.json() as { html: string; windowLabel: string };
      setPreview({ ...result, fingerprint: reportFingerprint });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to preview this report.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCsv = async () => {
    if (!validateReport(false)) return;
    setBusyAction('csv');
    try {
      const response = await fetch('/api/admin/dashboard-report/csv', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reportPayload)
      });
      if (!response.ok) throw new Error(await response.text() || 'Unable to download this report.');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `dashboard-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success('Report CSV downloaded.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to download this report.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrimaryAction = async () => {
    if (!validateReport(true)) return;
    const savingSchedule = cadence !== 'one-time';
    setBusyAction(savingSchedule ? 'schedule' : 'send');
    try {
      const url = savingSchedule
        ? `/api/admin/scheduled-reports${editingScheduleId ? `/${editingScheduleId}` : ''}`
        : '/api/admin/dashboard-report';
      const response = await fetch(url, {
        method: savingSchedule && editingScheduleId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...reportPayload,
          recipients,
          attachCsv: config.attachCsv,
          ...(savingSchedule ? {
            name: scheduleName.trim() || undefined,
            cadence,
            enabled: editingScheduleId ? editingScheduleEnabled : true
          } : {})
        })
      });
      if (!response.ok) throw new Error(await response.text() || 'Unable to save or send this report.');
      if (savingSchedule) {
        toast.success(editingScheduleId ? 'Scheduled report updated.' : 'Scheduled report saved.');
        setEditingScheduleId(null);
        setScheduleName('');
        setCadence('one-time');
        await refreshSchedules();
      } else {
        toast.success(`Report sent to ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save or send this report.');
    } finally {
      setBusyAction(null);
    }
  };

  const loadSchedule = (schedule: ScheduledReportSummary) => {
    setConfig({
      reportName: schedule.reportName,
      reportTimeframe: schedule.reportTimeframe,
      customStartDate: schedule.customStartDate ?? '',
      customEndDate: schedule.customEndDate ?? '',
      metrics: schedule.metrics.filter((metric) => METRIC_IDS.has(metric)),
      metricSettings: schedule.metricSettings ?? {},
      upcomingClosingDays: schedule.upcomingClosingDays ?? 7,
      recipients: schedule.recipients.join(', '),
      network: schedule.network,
      attachCsv: schedule.attachCsv
    });
    setEditingScheduleId(schedule.id);
    setEditingScheduleEnabled(schedule.enabled);
    setScheduleName(schedule.name);
    setCadence(schedule.cadence);
    setSelectedPreset('');
    setPreview(null);
    builderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleScheduleAction = async (schedule: ScheduledReportSummary, action: 'toggle' | 'delete') => {
    if (action === 'delete' && !window.confirm(`Delete schedule "${schedule.name}"?`)) return;
    setPendingScheduleId(schedule.id);
    try {
      const response = await fetch(`/api/admin/scheduled-reports/${schedule.id}`, {
        method: action === 'delete' ? 'DELETE' : 'PATCH',
        ...(action === 'toggle' ? {
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !schedule.enabled })
        } : {})
      });
      if (!response.ok) throw new Error(await response.text() || 'Unable to update this schedule.');
      if (action === 'delete' && editingScheduleId === schedule.id) {
        setEditingScheduleId(null);
        setCadence('one-time');
        setScheduleName('');
      }
      if (action === 'toggle' && editingScheduleId === schedule.id) setEditingScheduleEnabled(!schedule.enabled);
      await refreshSchedules();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update this schedule.');
    } finally {
      setPendingScheduleId(null);
    }
  };

  const savePreset = () => {
    const name = presetName.trim();
    if (!name) { toast.error('Enter a preset name.'); return; }
    if (!validateReport(false)) return;
    const next = presets.some((preset) => preset.name === name)
      ? presets.map((preset) => preset.name === name ? { name, config } : preset)
      : [...presets, { name, config }];
    try {
      window.localStorage.setItem(PRESET_KEY, JSON.stringify(next));
      setPresets(next);
      setSelectedPreset(name);
      setPresetName('');
      toast.success(`Preset "${name}" saved on this browser.`);
    } catch {
      toast.error('This browser could not save the preset.');
    }
  };

  const loadPreset = (name: string) => {
    setSelectedPreset(name);
    const preset = presets.find((item) => item.name === name);
    if (!preset) return;
    setConfig(preset.config);
    setEditingScheduleId(null);
    setCadence('one-time');
    setScheduleName('');
    setPreview(null);
  };

  return (
    <div ref={builderRef} className="scroll-mt-6 space-y-5">
      <FieldGroup title="Dashboard metric reports" description="Build one report with a different date range for each section. Preview it, send it, or schedule it.">
        {editingScheduleId ? (
          <div className="text-info-on-soft mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-info-soft px-3 py-2 text-sm">
            <span>Editing schedule: <strong>{scheduleName}</strong>{editingScheduleEnabled ? '' : ' (paused)'}</span>
            <Button variant="ghost" size="sm" onClick={() => { setEditingScheduleId(null); setScheduleName(''); setCadence('one-time'); }}>Use as new report</Button>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1.5">
            <FieldLabel label="Report name" />
            <Input maxLength={160} value={config.reportName} onChange={(event) => updateConfig({ reportName: event.target.value })} placeholder="Weekly performance & follow-up" />
          </label>
          <label className="block space-y-1.5">
            <FieldLabel label="Default date range" />
            <select aria-label="Default date range" className={selectFieldClasses} value={config.reportTimeframe} onChange={(event) => updateConfig({ reportTimeframe: event.target.value as DashboardReportTimeframe })}>
              {DASHBOARD_REPORT_TIMEFRAMES.map((timeframe) => <option key={timeframe} value={timeframe}>{timeframeLabel(timeframe)}</option>)}
            </select>
            <p className="text-xs text-foreground-subtle">Applies to sections set to “Use default.”</p>
          </label>
          <label className="block space-y-1.5">
            <FieldLabel label="Referral channel" />
            <select className={selectFieldClasses} value={config.network} onChange={(event) => updateConfig({ network: event.target.value as NetworkFilter })}>
              <option value="ALL">All channels</option><option value="AHA">AHA</option><option value="AHA_OOS">AHA OOS</option><option value="AGIT">AGIT</option>
            </select>
          </label>
        </div>
        {defaultDatesAreCustom ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5"><FieldLabel label="Default start date" /><Input type="date" value={config.customStartDate} max={config.customEndDate || undefined} onChange={(event) => updateConfig({ customStartDate: event.target.value })} /></label>
            <label className="block space-y-1.5"><FieldLabel label="Default end date" /><Input type="date" value={config.customEndDate} min={config.customStartDate || undefined} onChange={(event) => updateConfig({ customEndDate: event.target.value })} /></label>
          </div>
        ) : null}

        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted/50 px-4 py-3">
            <h4 className="text-sm font-semibold text-foreground">Report sections</h4>
            <span className="text-xs text-foreground-subtle">{config.metrics.length} included</span>
          </div>
          <div role="list" aria-label="Report sections in email order" className="divide-y divide-border">
            {config.metrics.map((metric, metricIndex) => {
              const name = METRIC_NAMES.get(metric) ?? metric;
              const settings = config.metricSettings[metric];
              return (
                <div
                  key={metric}
                  role="listitem"
                  aria-label={name}
                  ref={(element) => { if (element) rowRefs.current.set(metric, element); else rowRefs.current.delete(metric); }}
                  className={`relative grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(190px,240px)_72px] sm:items-start ${drag?.section === metric ? 'bg-surface-muted opacity-50' : ''}`}
                >
                  {drag?.before === metric ? <span aria-hidden className="absolute inset-x-3 top-0 z-10 h-0.5 rounded-full bg-primary" /> : null}
                  {drag && drag.before === null && metricIndex === config.metrics.length - 1 ? <span aria-hidden className="absolute inset-x-3 bottom-0 z-10 h-0.5 rounded-full bg-primary" /> : null}
                  <div className="min-w-0 pr-20 sm:pr-0">
                    <h5 className="text-sm font-medium text-foreground">{name}</h5>
                    <p className="mt-1 text-xs leading-5 text-foreground-subtle">{METRIC_DESCRIPTIONS[metric]}</p>
                  </div>
                  <div className="space-y-2">
                    {metric === 'overduePayments' ? (
                      <div className="flex min-h-[36px] items-center gap-2 text-sm text-foreground-muted"><CalendarDays className="h-4 w-4 shrink-0" aria-hidden />As of report day</div>
                    ) : metric === 'upcomingClosings' ? (
                      <label className="flex items-center gap-2 text-sm text-foreground-muted">
                        <span>Next</span><Input aria-label="Upcoming closings days" type="number" min={1} max={90} value={Number.isNaN(config.upcomingClosingDays) ? '' : config.upcomingClosingDays} onChange={(event) => updateConfig({ upcomingClosingDays: event.target.value === '' ? NaN : Number(event.target.value) })} className="text-numeric w-20" /><span>days</span>
                      </label>
                    ) : (
                      <>
                        <select aria-label={`${name} date range`} className={selectFieldClasses} value={settings?.timeframe ?? 'default'} onChange={(event) => updateMetricSettings(metric, event.target.value === 'default' ? undefined : { ...settings, timeframe: event.target.value as DashboardReportTimeframe })}>
                          <option value="default">Use default · {timeframeLabel(config.reportTimeframe)}</option>
                          {DASHBOARD_REPORT_TIMEFRAMES.map((timeframe) => <option key={timeframe} value={timeframe}>{timeframeLabel(timeframe)}</option>)}
                        </select>
                        {settings?.timeframe === 'Custom export window' ? (
                          <div className="grid gap-2">
                            <label className="block space-y-1"><span className="text-xs text-foreground-subtle">Start date</span><Input aria-label={`${name} start date`} type="date" value={settings.customStartDate ?? ''} max={settings.customEndDate || undefined} onChange={(event) => updateMetricSettings(metric, { ...settings, customStartDate: event.target.value })} /></label>
                            <label className="block space-y-1"><span className="text-xs text-foreground-subtle">End date</span><Input aria-label={`${name} end date`} type="date" value={settings.customEndDate ?? ''} min={settings.customStartDate || undefined} onChange={(event) => updateMetricSettings(metric, { ...settings, customEndDate: event.target.value })} /></label>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="absolute right-3 top-3 flex items-center gap-1 sm:static sm:justify-self-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`h-8 w-8 touch-none text-foreground-subtle ${drag ? 'cursor-grabbing' : 'cursor-grab'}`}
                      aria-label={`Move ${name}`}
                      aria-describedby={reorderHintId}
                      title="Drag to reorder, or use the arrow keys"
                      disabled={config.metrics.length < 2}
                      onPointerDown={(event) => startDrag(event, metric)}
                      onKeyDown={(event) => moveWithKeyboard(event, metric)}
                    ><GripVertical className="h-4 w-4" aria-hidden /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove ${name}`} onClick={() => updateConfig({ metrics: config.metrics.filter((item) => item !== metric) })}><X className="h-4 w-4" aria-hidden /></Button>
                  </div>
                </div>
              );
            })}
          </div>
          {config.metrics.length === 0 ? <p className="px-4 py-6 text-sm text-foreground-subtle">Add a section below to start your report.</p> : null}
          {availableMetrics.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-border bg-surface-muted/30 px-4 py-3">
              <Plus className="hidden h-4 w-4 text-foreground-subtle sm:block" aria-hidden />
              <select aria-label="Add report section" className={`${selectFieldClasses} sm:max-w-sm`} value="" onChange={(event) => { if (event.target.value) updateConfig({ metrics: [...config.metrics, event.target.value as DashboardReportMetricId] }); }}>
                <option value="">Add a report section…</option>
                {availableMetrics.map((metric) => <option key={metric.id} value={metric.id}>{metric.label}</option>)}
              </select>
              <Button variant="ghost" size="sm" onClick={() => updateConfig({ metrics: [...config.metrics, ...availableMetrics.map((metric) => metric.id)] })}>Add all sections</Button>
            </div>
          ) : null}
        </div>
        <p id={reorderHintId} className="mt-2 text-xs text-foreground-subtle">Drag the dots to change section order, or focus them and use ↑ / ↓. Home and End move a section to the beginning or end.</p>
        <p className="mt-1 text-xs text-foreground-subtle">Your email and CSV follow this order. Each section shows its own dates, and relative ranges update with every scheduled delivery.</p>
        <p aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</p>
        {drag ? (
          <div aria-hidden className="pointer-events-none fixed z-50 flex max-w-[calc(100vw-32px)] items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm font-medium text-foreground shadow-lg" style={{ left: Math.max(16, Math.min(drag.clientX - 180, window.innerWidth - 300)), top: Math.max(8, drag.clientY - 44) }}>
            <GripVertical className="h-4 w-4 shrink-0" />{METRIC_NAMES.get(drag.section)}
          </div>
        ) : null}

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <label className="block space-y-1.5">
            <FieldLabel label="Recipients" hint="comma-separated" />
            <Textarea value={config.recipients} onChange={(event) => updateConfig({ recipients: event.target.value })} className="h-24" placeholder="name@company.com, team@company.com" />
            <p className="text-xs text-foreground-subtle">{recipients.length} recipient{recipients.length === 1 ? '' : 's'} · Only needed to send or schedule.</p>
            {invalidRecipients.length > 0 ? <p className="break-words text-xs text-danger">Check: {invalidRecipients.join(', ')}</p> : null}
          </label>
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <FieldLabel label="Delivery" />
              <select className={selectFieldClasses} value={cadence} onChange={(event) => setCadence(event.target.value as Cadence)}>
                {!editingScheduleId ? <option value="one-time">Send once</option> : null}
                <option value="daily">Daily, 7am MT</option><option value="weekly">Weekly · Monday, 7am MT</option><option value="monthly">Monthly · 1st, 7am MT</option>
              </select>
            </label>
            {cadence !== 'one-time' ? <label className="block space-y-1.5"><FieldLabel label="Schedule name" /><Input maxLength={160} value={scheduleName} onChange={(event) => setScheduleName(event.target.value)} placeholder={`${config.reportName} (${cadence})`} /></label> : null}
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground-muted"><input type="checkbox" checked={config.attachCsv} onChange={(event) => updateConfig({ attachCsv: event.target.checked })} className="h-4 w-4 rounded border-border-strong accent-primary" />Attach CSV to the email</label>
          </div>
        </div>

        <details className="mt-5 rounded-lg border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-foreground">Saved report presets <span className="ml-1 text-xs font-normal text-foreground-subtle">Reuse these choices on this browser</span></summary>
          <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label className="block space-y-1.5"><FieldLabel label="Load preset" /><select className={selectFieldClasses} value={selectedPreset} onChange={(event) => loadPreset(event.target.value)}><option value="">Choose a preset…</option>{presets.map((preset) => <option key={preset.name} value={preset.name}>{preset.name}</option>)}</select></label>
            <label className="block space-y-1.5"><FieldLabel label="Preset name" /><Input value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="My weekly report" /></label>
            <Button variant="secondary" onClick={savePreset}>Save preset</Button>
          </div>
        </details>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
          <p className="max-w-sm text-xs text-foreground-subtle">{cadence === 'one-time' ? 'Preview the email with current data before sending.' : `Delivery: ${describeCadence(cadence)}. ${editingScheduleId && !editingScheduleEnabled ? 'This schedule will stay paused.' : ''}`}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" leadingIcon={<Eye className="h-4 w-4" aria-hidden />} disabled={busyAction !== null} loading={busyAction === 'preview'} onClick={() => void handlePreview()}>{busyAction === 'preview' ? 'Building preview…' : 'Preview email'}</Button>
            <Button variant="outline" leadingIcon={<Download className="h-4 w-4" aria-hidden />} disabled={busyAction !== null} loading={busyAction === 'csv'} onClick={() => void handleDownloadCsv()}>Download CSV</Button>
            <Button leadingIcon={cadence === 'one-time' ? <Mail className="h-4 w-4" aria-hidden /> : <CalendarDays className="h-4 w-4" aria-hidden />} disabled={busyAction !== null} loading={busyAction === 'send' || busyAction === 'schedule'} onClick={() => void handlePrimaryAction()}>{busyAction === 'send' ? 'Sending…' : busyAction === 'schedule' ? 'Saving…' : cadence === 'one-time' ? 'Send report now' : editingScheduleId ? 'Save schedule changes' : 'Save schedule'}</Button>
          </div>
        </div>

        {preview ? (
          <div className="mt-5 overflow-hidden rounded-lg border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted px-4 py-3">
              <div><h4 className="text-sm font-medium text-foreground">Email preview</h4><p className="text-xs text-foreground-subtle">{previewIsCurrent ? preview.windowLabel : 'Report choices changed. Refresh the preview to see your latest selections.'}</p></div>
              <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>Close preview</Button>
            </div>
            {previewIsCurrent ? <iframe title="Dashboard report email preview" srcDoc={preview.html} sandbox="" className="h-[640px] w-full bg-white" /> : <div className="p-6 text-center"><Button variant="secondary" loading={busyAction === 'preview'} disabled={busyAction !== null} onClick={() => void handlePreview()}>Refresh preview</Button></div>}
          </div>
        ) : null}
      </FieldGroup>

      <FieldGroup title="Scheduled reports" description="Edit the sections, date ranges, or recipients for an existing delivery. All times are Mountain Time." action={<span className="text-xs text-foreground-subtle">{schedulesLoading ? 'Loading…' : `${schedules.filter((schedule) => schedule.enabled).length} enabled`}</span>}>
        {schedulesError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm text-danger"><span>Unable to load saved schedules.</span><Button variant="secondary" size="sm" onClick={() => void refreshSchedules()}>Try again</Button></div> : null}
        {schedules.length === 0 && !schedulesLoading && !schedulesError ? <p className="rounded-lg border border-dashed border-border bg-surface-muted/30 px-4 py-6 text-center text-sm text-foreground-subtle">No scheduled reports yet. Choose a recurring delivery above, then save your schedule.</p> : null}
        <ul className="divide-y divide-border">
          {schedules.map((schedule) => (
            <li key={schedule.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-foreground">{schedule.name}{!schedule.enabled ? <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-normal text-foreground-muted">Paused</span> : null}</p>
                <p className="text-xs text-foreground-subtle">{describeCadence(schedule.cadence)} · {schedule.metrics.length} sections · {schedule.network === 'ALL' ? 'All channels' : schedule.network.replace('_', ' ')}</p>
                <p className="break-words text-xs text-foreground-subtle">To: {schedule.recipients.join(', ')}</p>
                <p className="text-xs text-foreground-subtle">{schedule.enabled ? `Next: ${formatRunAt(schedule.nextRunAt)} MT · ` : ''}Last sent: {formatRunAt(schedule.lastRunAt)}{schedule.lastRunAt ? ' MT' : ''}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button variant="secondary" size="sm" disabled={busyAction !== null || pendingScheduleId !== null} onClick={() => loadSchedule(schedule)}>Edit</Button>
                <Button variant="ghost" size="sm" disabled={pendingScheduleId !== null} onClick={() => void handleScheduleAction(schedule, 'toggle')}>{schedule.enabled ? 'Pause' : 'Resume'}</Button>
                <Button variant="ghost" size="sm" disabled={pendingScheduleId !== null} className="text-danger hover:bg-danger-soft hover:text-danger" onClick={() => void handleScheduleAction(schedule, 'delete')}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      </FieldGroup>
    </div>
  );
}
