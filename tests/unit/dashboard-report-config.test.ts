import { dashboardReportConfigSchema, describeReportWindow, resolveReportDateRange } from '@/lib/dashboard-report-config';
import { reportDeliverySchema } from '@/lib/server/dashboard-report-request';

describe('dashboard report calendar windows', () => {
  it('uses the completed calendar quarter, including across a year boundary', () => {
    expect(resolveReportDateRange('Last quarter', undefined, undefined, new Date('2027-01-12T12:00:00Z'))).toEqual({
      start: new Date('2026-10-01T06:00:00.000Z'),
      end: new Date('2027-01-01T06:59:59.999Z')
    });
  });

  it('keeps last week Monday through Sunday on the Mountain calendar across DST', () => {
    expect(resolveReportDateRange('Last week', undefined, undefined, new Date('2026-11-02T15:00:00Z'))).toEqual({
      start: new Date('2026-10-26T06:00:00.000Z'),
      end: new Date('2026-11-02T06:59:59.999Z')
    });
  });

  it('resolves a custom date without shifting it to the previous day', () => {
    expect(resolveReportDateRange('Custom export window', '2026-03-08', '2026-03-08')).toEqual({
      start: new Date('2026-03-08T07:00:00.000Z'),
      end: new Date('2026-03-09T05:59:59.999Z')
    });
    expect(describeReportWindow('Custom export window', '2026-03-08', '2026-03-08')).toBe('Mar 8, 2026 – Mar 8, 2026');
  });

  it('resolves year to date from the local year even before UTC catches up', () => {
    const range = resolveReportDateRange('Year to date', undefined, undefined, new Date('2027-01-01T01:00:00Z'));
    expect(range.start?.toISOString()).toBe('2026-01-01T07:00:00.000Z');
    expect(range.end?.toISOString()).toBe('2027-01-01T06:59:59.999Z');
  });
});

describe('dashboard report validation', () => {
  it('accepts a legacy report and supplies backward-compatible defaults', () => {
    const config = dashboardReportConfigSchema.parse({ metrics: ['summary'], reportTimeframe: 'This month' });
    expect(config.metricSettings).toEqual({});
    expect(config.upcomingClosingDays).toBe(7);
    expect(config.network).toBe('ALL');
  });

  it('preserves independent windows without requiring recipients', () => {
    const config = dashboardReportConfigSchema.parse({
      metrics: ['closeRate', 'contracts', 'upcomingClosings'],
      metricSettings: { closeRate: { timeframe: 'Last quarter' }, contracts: { timeframe: 'Last week' } },
      upcomingClosingDays: 14
    });
    expect(config.metricSettings.closeRate?.timeframe).toBe('Last quarter');
    expect(config.metricSettings.contracts?.timeframe).toBe('Last week');
    expect(config.upcomingClosingDays).toBe(14);
  });

  it.each([
    { metrics: ['unrecognized'] },
    { metrics: ['closeRate'], reportTimeframe: 'Anything' },
    { metrics: ['closeRate'], metricSettings: { closeRate: { timeframe: 'Custom export window', customStartDate: '2026-03-10', customEndDate: '2026-03-01' } } },
    { metrics: ['closeRate'], reportTimeframe: 'Custom export window', customStartDate: '2026-02-30', customEndDate: '2026-03-10' },
    { metrics: ['closeRate'], reportTimeframe: 'Custom export window' },
    { metrics: ['upcomingClosings'], upcomingClosingDays: 0 },
    { metrics: ['upcomingClosings'], upcomingClosingDays: 91 },
    { metrics: ['upcomingClosings'], upcomingClosingDays: 7.5 }
  ])('rejects invalid or incomplete report settings: %p', (payload) => {
    expect(dashboardReportConfigSchema.safeParse(payload).success).toBe(false);
  });

  it('ignores unused custom dates when each selected section has its own range', () => {
    expect(dashboardReportConfigSchema.safeParse({
      metrics: ['closeRate', 'overduePayments'], reportTimeframe: 'Custom export window',
      metricSettings: { closeRate: { timeframe: 'Year to date' } }
    }).success).toBe(true);
  });

  it('deduplicates recipients and requires them only for delivery', () => {
    expect(reportDeliverySchema.parse({ recipients: 'ops@example.com, leader@example.com;ops@example.com' }).recipients)
      .toEqual(['ops@example.com', 'leader@example.com']);
    expect(reportDeliverySchema.safeParse({ recipients: '' }).success).toBe(false);
    expect(reportDeliverySchema.safeParse({ recipients: 'invalid' }).success).toBe(false);
  });
});
