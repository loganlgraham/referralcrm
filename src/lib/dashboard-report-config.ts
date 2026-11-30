import { addDays, endOfDay, endOfMonth, endOfQuarter, startOfDay, startOfMonth, startOfQuarter, startOfWeek, startOfYear, subDays, subMonths, subQuarters, subWeeks } from 'date-fns';
import { formatInTimeZone, utcToZonedTime, zonedTimeToUtc } from 'date-fns-tz';
import { z } from 'zod';

export const REPORT_TIME_ZONE = 'America/Denver';

export const DASHBOARD_REPORT_METRICS = [
  { id: 'closeRate', label: 'Close rate' },
  { id: 'preApprovals', label: 'Mortgage consultant transfers' },
  { id: 'contracts', label: 'New contracts' },
  { id: 'overduePayments', label: 'Overdue referral fee payments' },
  { id: 'upcomingClosings', label: 'Upcoming closings' },
  { id: 'summary', label: 'Executive summary' },
  { id: 'revenue', label: 'Revenue trend by period' },
  { id: 'deals', label: 'Deals closed, pipeline, and under contract' },
  { id: 'funnel', label: 'Conversion funnel by stage' },
  { id: 'attachRate', label: 'AFC and agent attach rates' },
  { id: 'geography', label: 'Revenue by state' },
  { id: 'network', label: 'Network breakdown (AHA / AHA OOS / AGIT / Unpaired)' },
  { id: 'termination', label: 'Terminated deals & lost referral fees' }
] as const;

export const DASHBOARD_REPORT_TIMEFRAMES = ['This week', 'Last week', 'This month', 'Last month', 'Last quarter', 'Last 90 days', 'Year to date', 'All', 'Custom export window'] as const;
export type DashboardReportMetricId = (typeof DASHBOARD_REPORT_METRICS)[number]['id'];
export type DashboardReportTimeframe = (typeof DASHBOARD_REPORT_TIMEFRAMES)[number];
export type NetworkFilter = 'ALL' | 'AHA' | 'AHA_OOS' | 'AGIT';
export type MetricReportSettings = {
  timeframe: DashboardReportTimeframe;
  customStartDate?: string;
  customEndDate?: string;
};
export type DashboardReportOptions = {
  metricSettings?: Partial<Record<DashboardReportMetricId, MetricReportSettings>>;
  upcomingClosingDays?: number;
};

const metricIds = DASHBOARD_REPORT_METRICS.map(({ id }) => id) as [DashboardReportMetricId, ...DashboardReportMetricId[]];
const dateString = z.string().refine((value) => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Choose a valid calendar date.');
const metricSettingsSchema = z.object({
  timeframe: z.enum(DASHBOARD_REPORT_TIMEFRAMES),
  customStartDate: dateString.optional(),
  customEndDate: dateString.optional()
});

export const dashboardReportConfigSchema = z.object({
  reportName: z.string().trim().max(160).optional().transform((value) => value || 'Performance dashboard export'),
  reportTimeframe: z.enum(DASHBOARD_REPORT_TIMEFRAMES).default('This month'),
  customStartDate: dateString.nullish().transform((value) => value || undefined),
  customEndDate: dateString.nullish().transform((value) => value || undefined),
  metrics: z.array(z.enum(metricIds)).min(1, 'Select at least one report section.').transform((values) => Array.from(new Set(values))),
  network: z.enum(['ALL', 'AHA', 'AHA_OOS', 'AGIT']).default('ALL'),
  metricSettings: z.record(z.enum(metricIds), metricSettingsSchema).default({}),
  upcomingClosingDays: z.number().int().min(1).max(90).default(7)
}).superRefine((config, context) => {
  for (const metric of config.metrics) {
    if (metric === 'overduePayments' || metric === 'upcomingClosings') continue;
    const settings = config.metricSettings[metric];
    const timeframe = settings?.timeframe ?? config.reportTimeframe;
    const start = settings ? settings.customStartDate : config.customStartDate;
    const end = settings ? settings.customEndDate : config.customEndDate;
    if (timeframe === 'Custom export window' && (!start || !end || start > end)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a start and end date in order for each custom date range.', path: settings ? ['metricSettings', metric] : ['customStartDate'] });
    }
  }
});

/** Calendar windows follow the same Mountain-time business calendar as report delivery. */
export function resolveReportDateRange(timeframe: string, customStartDate?: string, customEndDate?: string, now: Date = new Date()): { start: Date | null; end: Date | null } {
  const localNow = utcToZonedTime(now, REPORT_TIME_ZONE);
  const utcRange = (start: Date, end: Date) => ({ start: zonedTimeToUtc(start, REPORT_TIME_ZONE), end: zonedTimeToUtc(end, REPORT_TIME_ZONE) });
  switch (timeframe) {
    case 'This week': {
      const start = startOfWeek(localNow, { weekStartsOn: 1 });
      return utcRange(start, endOfDay(addDays(start, 6)));
    }
    case 'Last week': {
      const start = startOfWeek(subWeeks(localNow, 1), { weekStartsOn: 1 });
      return utcRange(start, endOfDay(addDays(start, 6)));
    }
    case 'This month': return utcRange(startOfMonth(localNow), endOfMonth(localNow));
    case 'Last month': {
      const month = subMonths(localNow, 1);
      return utcRange(startOfMonth(month), endOfMonth(month));
    }
    case 'Last quarter': {
      const quarter = subQuarters(localNow, 1);
      return utcRange(startOfQuarter(quarter), endOfQuarter(quarter));
    }
    case 'Last 90 days': return utcRange(startOfDay(subDays(localNow, 89)), endOfDay(localNow));
    case 'Year to date': return utcRange(startOfYear(localNow), endOfDay(localNow));
    case 'Custom export window': return {
      start: customStartDate ? zonedTimeToUtc(`${customStartDate}T00:00:00.000`, REPORT_TIME_ZONE) : null,
      end: customEndDate ? zonedTimeToUtc(`${customEndDate}T23:59:59.999`, REPORT_TIME_ZONE) : null
    };
    case 'All': return { start: null, end: null };
    default: throw new Error('Choose a supported report date range.');
  }
}

export function describeReportWindow(timeframe: string, customStartDate?: string, customEndDate?: string, now: Date = new Date()): string {
  const range = resolveReportDateRange(timeframe, customStartDate, customEndDate, now);
  if (!range.start || !range.end) return 'All time';
  const dates = `${formatInTimeZone(range.start, REPORT_TIME_ZONE, 'MMM d, yyyy')} – ${formatInTimeZone(range.end, REPORT_TIME_ZONE, 'MMM d, yyyy')}`;
  return timeframe === 'Custom export window' ? dates : `${timeframe} · ${dates}`;
}
