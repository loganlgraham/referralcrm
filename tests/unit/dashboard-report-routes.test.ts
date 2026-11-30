/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST as previewReport } from '@/app/api/admin/dashboard-report/preview/route';
import { POST as downloadReport } from '@/app/api/admin/dashboard-report/csv/route';
import { POST as sendReport } from '@/app/api/admin/dashboard-report/route';
import { POST as createSchedule, GET as listSchedules } from '@/app/api/admin/scheduled-reports/route';
import { PATCH as updateSchedule } from '@/app/api/admin/scheduled-reports/[id]/route';
import { GET as runSchedules } from '@/app/api/cron/scheduled-reports/route';
import { requireAdmin } from '@/lib/auth';
import { buildDashboardReport } from '@/lib/server/dashboard-report';
import { ScheduledReport } from '@/models/scheduled-report';
import { sendTransactionalEmail } from '@/lib/email';

jest.mock('@/lib/auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/app-origin', () => ({ getAppOrigin: () => 'https://referrio.app' }));
jest.mock('@/lib/server/dashboard-report', () => ({ buildDashboardReport: jest.fn() }));
jest.mock('@/lib/email', () => ({ isTransactionalEmailConfigured: () => true, sendTransactionalEmail: jest.fn() }));
jest.mock('@/models/scheduled-report', () => ({
  ScheduledReport: { create: jest.fn(), find: jest.fn(), findById: jest.fn(), findByIdAndUpdate: jest.fn() },
  computeNextRunAt: () => new Date('2026-12-07T14:00:00Z')
}));

const id = '507f1f77bcf86cd799439011';
const options = {
  reportName: 'Weekly review', reportTimeframe: 'This month',
  metrics: ['closeRate', 'contracts', 'upcomingClosings'],
  metricSettings: { closeRate: { timeframe: 'Year to date' }, contracts: { timeframe: 'Last week' } },
  upcomingClosingDays: 7, network: 'ALL'
};
const schedule = {
  ...options, _id: id, name: 'Monday review', recipients: ['ops@example.com'], attachCsv: true,
  cadence: 'weekly', enabled: true, nextRunAt: new Date('2026-12-07T14:00:00Z'), lastRunAt: null,
  save: jest.fn()
};
const request = (body: unknown, method = 'POST') => new NextRequest('https://referrio.app/api/admin/dashboard-report', {
  method, headers: { 'Content-Type': 'application/json', cookie: 'session=fixture' }, body: JSON.stringify(body)
});

describe('report routes and schedule persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(requireAdmin).mockResolvedValue({ user: { id: 'admin', role: 'admin' }, expires: '' } as never);
    jest.mocked(buildDashboardReport).mockResolvedValue({ html: '<p>Report</p>', text: 'Report', csv: 'Report', sections: [], windowLabel: 'Custom section dates', reportName: 'Weekly review', range: { start: null, end: null } });
    jest.mocked(ScheduledReport.create).mockResolvedValue(schedule as never);
    jest.mocked(ScheduledReport.findById).mockReturnValue({ lean: async () => schedule } as never);
    jest.mocked(ScheduledReport.findByIdAndUpdate).mockReturnValue({ lean: async () => schedule } as never);
    jest.mocked(sendTransactionalEmail).mockResolvedValue(true);
  });

  it('previews mixed dates without recipients or sending email', async () => {
    const response = await previewReport(request(options));
    expect(response.status).toBe(200);
    expect((await response.json()).html).toBe('<p>Report</p>');
    expect(buildDashboardReport).toHaveBeenCalledWith(expect.objectContaining({ metricSettings: options.metricSettings, upcomingClosingDays: 7 }));
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('rejects unauthorized previews before assembling data', async () => {
    jest.mocked(requireAdmin).mockRejectedValue({ status: 403, message: 'Forbidden' });
    expect((await previewReport(request(options))).status).toBe(403);
    expect(buildDashboardReport).not.toHaveBeenCalled();
  });

  it('rejects invalid custom dates without building a report', async () => {
    const response = await previewReport(request({ ...options, metricSettings: { closeRate: { timeframe: 'Custom export window' } } }));
    expect(response.status).toBe(400);
    expect(buildDashboardReport).not.toHaveBeenCalled();
  });

  it('stores and lists the complete report configuration', async () => {
    const response = await createSchedule(request({ ...options, recipients: 'ops@example.com', cadence: 'weekly' }));
    expect(response.status).toBe(200);
    expect(ScheduledReport.create).toHaveBeenCalledWith(expect.objectContaining({ metricSettings: options.metricSettings, upcomingClosingDays: 7 }));
    jest.mocked(ScheduledReport.find).mockReturnValue({ sort: () => ({ lean: async () => [schedule] }) } as never);
    const result = await (await listSchedules()).json();
    expect(result.schedules[0].metricSettings).toEqual(options.metricSettings);
    expect(result.schedules[0].upcomingClosingDays).toBe(7);
  });

  it('preserves a reordered section list through previews, CSV, email, and saved schedules', async () => {
    const metrics = ['upcomingClosings', 'contracts', 'closeRate'];
    const reordered = { ...options, metrics };
    await previewReport(request(reordered));
    await downloadReport(request(reordered));
    await sendReport(request({ ...reordered, recipients: ['ops@example.com'] }));
    for (const [input] of jest.mocked(buildDashboardReport).mock.calls) {
      expect(input.metrics).toEqual(metrics);
    }
    await createSchedule(request({ ...reordered, recipients: ['ops@example.com'], cadence: 'weekly' }));
    expect(ScheduledReport.create).toHaveBeenCalledWith(expect.objectContaining({ metrics }));
    await updateSchedule(request({ metrics }, 'PATCH'), { params: { id } });
    expect(ScheduledReport.findByIdAndUpdate).toHaveBeenCalledWith(id, expect.objectContaining({ metrics }), expect.anything());
  });

  it('edits section dates and preserves them when pausing a schedule', async () => {
    const updatedSettings = { closeRate: { timeframe: 'Last quarter' }, contracts: { timeframe: 'Last week' } };
    expect((await updateSchedule(request({ metricSettings: updatedSettings }, 'PATCH'), { params: { id } })).status).toBe(200);
    expect(ScheduledReport.findByIdAndUpdate).toHaveBeenLastCalledWith(id, expect.objectContaining({ metricSettings: updatedSettings }), expect.anything());
    expect((await updateSchedule(request({ enabled: false }, 'PATCH'), { params: { id } })).status).toBe(200);
    expect(ScheduledReport.findByIdAndUpdate).toHaveBeenLastCalledWith(id, expect.objectContaining({ metricSettings: options.metricSettings, enabled: false }), expect.anything());
  });

  it('rejects invalid schedules and clearing all recipients', async () => {
    expect((await updateSchedule(request({ cadence: 'hourly' }, 'PATCH'), { params: { id } })).status).toBe(400);
    expect((await updateSchedule(request({ recipients: [] }, 'PATCH'), { params: { id } })).status).toBe(400);
    expect(ScheduledReport.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('keeps legacy schedules editable and supplies new option defaults without replacing their old range', async () => {
    const legacy = {
      ...schedule,
      reportTimeframe: 'Last month',
      metrics: ['summary'],
      metricSettings: undefined,
      upcomingClosingDays: undefined,
      customStartDate: null,
      customEndDate: null
    };
    jest.mocked(ScheduledReport.findById).mockReturnValue({ lean: async () => legacy } as never);
    expect((await updateSchedule(request({ enabled: false }, 'PATCH'), { params: { id } })).status).toBe(200);
    expect(ScheduledReport.findByIdAndUpdate).toHaveBeenLastCalledWith(id, expect.objectContaining({
      reportTimeframe: 'Last month', metrics: ['summary'], metricSettings: {}, upcomingClosingDays: 7, enabled: false
    }), expect.anything());
  });

  it('clears removed custom dates explicitly so Mongoose does not preserve stale saved values', async () => {
    jest.mocked(ScheduledReport.findById).mockReturnValue({ lean: async () => ({
      ...schedule, customStartDate: '2026-01-01', customEndDate: '2026-01-31'
    }) } as never);
    expect((await updateSchedule(request({ customStartDate: '', customEndDate: '' }, 'PATCH'), { params: { id } })).status).toBe(200);
    expect(ScheduledReport.findByIdAndUpdate).toHaveBeenLastCalledWith(id, expect.objectContaining({
      customStartDate: null, customEndDate: null
    }), expect.anything());
  });

  it('downloads the same configured sections without requiring recipients or sending mail', async () => {
    const response = await downloadReport(request(options));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    expect(buildDashboardReport).toHaveBeenCalledWith(expect.objectContaining({ metricSettings: options.metricSettings }));
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('emails the configured sections and optional CSV to all reviewed recipients', async () => {
    const response = await sendReport(request({ ...options, recipients: 'ops@example.com,lead@example.com', attachCsv: true }));
    expect(response.status).toBe(200);
    expect(buildDashboardReport).toHaveBeenCalledWith(expect.objectContaining({ metricSettings: options.metricSettings }));
    expect(sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ['ops@example.com', 'lead@example.com'],
      attachments: [expect.objectContaining({ content: Buffer.from('Report', 'utf8') })]
    }));
  });

  it('uses saved section settings when the recurring job builds the email', async () => {
    const previous = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'report-test-secret';
    try {
      const reorderedMetrics = ['upcomingClosings', 'contracts', 'closeRate'];
      jest.mocked(ScheduledReport.find).mockResolvedValue([{ ...schedule, metrics: reorderedMetrics }] as never);
      const response = await runSchedules(new NextRequest('https://referrio.app/api/cron/scheduled-reports', {
        headers: { authorization: 'Bearer report-test-secret' }
      }));
      expect(response.status).toBe(200);
      expect(buildDashboardReport).toHaveBeenCalledWith(expect.objectContaining({ metricSettings: options.metricSettings, upcomingClosingDays: 7, metrics: reorderedMetrics }));
      expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
    } finally {
      if (previous === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previous;
    }
  });
});
