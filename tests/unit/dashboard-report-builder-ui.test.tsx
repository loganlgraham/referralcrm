import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { DashboardReportBuilder } from '@/components/forms/dashboard-report-builder';

jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const mockFetch = jest.fn();
const pausedSchedule = {
  id: 'schedule-1', name: 'Leadership weekly', reportName: 'Quarterly results and weekly activity',
  reportTimeframe: 'Last week', customStartDate: null, customEndDate: null,
  metrics: ['closeRate', 'contracts', 'upcomingClosings'],
  metricSettings: { closeRate: { timeframe: 'Last quarter' } },
  upcomingClosingDays: 7, network: 'ALL', recipients: ['leader@example.com'],
  cadence: 'weekly', attachCsv: true, enabled: false, lastRunAt: null,
  nextRunAt: '2026-12-07T14:00:00.000Z'
};

function reply(data: unknown) {
  return { ok: true, json: async () => data, text: async () => '' };
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  global.fetch = mockFetch;
  Element.prototype.scrollIntoView = jest.fn();
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/api/admin/scheduled-reports') return reply({ schedules: [] });
    if (url === '/api/admin/dashboard-report/preview') return reply({ html: '<h1>Performance report</h1>', windowLabel: 'Custom section dates' });
    return reply({ success: true });
  });
});

test('previews independent section dates without recipients and marks changed choices as stale', async () => {
  render(<DashboardReportBuilder />);
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());

  expect(screen.getByLabelText('Close rate date range')).toHaveValue('Year to date');
  expect(screen.getByLabelText('Mortgage consultant transfers date range')).toHaveValue('default');
  expect(screen.getByLabelText('Upcoming closings days')).toHaveValue(7);
  fireEvent.change(screen.getByLabelText('Close rate date range'), { target: { value: 'Last quarter' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview email' }));
  await screen.findByTitle('Dashboard report email preview');

  const previewCall = mockFetch.mock.calls.find(([url]) => url === '/api/admin/dashboard-report/preview');
  expect(JSON.parse(previewCall[1].body)).toMatchObject({
    reportTimeframe: 'Last week',
    metricSettings: { closeRate: { timeframe: 'Last quarter' } },
    upcomingClosingDays: 7,
    metrics: ['closeRate', 'preApprovals', 'contracts', 'overduePayments', 'upcomingClosings']
  });
  expect(JSON.parse(previewCall[1].body)).not.toHaveProperty('recipients');
  expect(screen.getByTitle('Dashboard report email preview')).toHaveAttribute('sandbox', '');
  expect(toast.error).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Close rate date range'), { target: { value: 'Year to date' } });
  expect(screen.queryByTitle('Dashboard report email preview')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Refresh preview' })).toBeInTheDocument();
});

test('validates a section custom date range and still requires recipients before sending', async () => {
  render(<DashboardReportBuilder />);
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  fireEvent.change(screen.getByLabelText('Close rate date range'), { target: { value: 'Custom export window' } });
  fireEvent.change(screen.getByLabelText('Close rate start date'), { target: { value: '2026-11-30' } });
  fireEvent.change(screen.getByLabelText('Close rate end date'), { target: { value: '2026-11-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview email' }));
  expect(toast.error).toHaveBeenCalledWith('Choose a valid start and end date for close rate.');
  expect(mockFetch.mock.calls.some(([url]) => url === '/api/admin/dashboard-report/preview')).toBe(false);

  fireEvent.change(screen.getByLabelText('Close rate end date'), { target: { value: '2026-12-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send report now' }));
  expect(toast.error).toHaveBeenCalledWith('Add at least one recipient email.');
  expect(mockFetch.mock.calls.some(([url]) => url === '/api/admin/dashboard-report')).toBe(false);
});

test('loads and edits a paused schedule with all section settings preserved', async () => {
  mockFetch.mockImplementation(async (url: string) => url === '/api/admin/scheduled-reports'
    ? reply({ schedules: [pausedSchedule] }) : reply({ success: true }));
  render(<DashboardReportBuilder />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  expect(screen.getByLabelText('Close rate date range')).toHaveValue('Last quarter');
  expect(screen.getByLabelText('Recipients', { exact: false })).toHaveValue('leader@example.com');
  expect(screen.getByText('This schedule will stay paused.', { exact: false })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Upcoming closings days'), { target: { value: '14' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save schedule changes' }));
  await waitFor(() => expect(mockFetch.mock.calls.some(([url]) => url === '/api/admin/scheduled-reports/schedule-1')).toBe(true));
  const patch = mockFetch.mock.calls.find(([url]) => url === '/api/admin/scheduled-reports/schedule-1');
  expect(patch[1].method).toBe('PATCH');
  expect(JSON.parse(patch[1].body)).toMatchObject({
    metricSettings: { closeRate: { timeframe: 'Last quarter' } },
    upcomingClosingDays: 14, enabled: false, cadence: 'weekly', attachCsv: true,
    recipients: ['leader@example.com']
  });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Scheduled report updated.'));
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
});

test('loads legacy presets using their original common date range', async () => {
  window.localStorage.setItem('dashboard-report-presets', JSON.stringify([{ name: 'Legacy monthly', config: {
    reportName: 'Monthly', reportTimeframe: 'Last month', customStartDate: '', customEndDate: '',
    metrics: ['summary', 'preApprovals'], recipients: '', network: 'ALL', attachCsv: false
  } }]));
  render(<DashboardReportBuilder />);
  await screen.findByRole('option', { name: 'Legacy monthly', hidden: true });
  fireEvent.change(screen.getByLabelText('Load preset'), { target: { value: 'Legacy monthly' } });
  expect(screen.getByLabelText('Executive summary date range')).toHaveValue('default');
  expect(screen.getByLabelText('Default date range')).toHaveValue('Last month');
  expect(screen.queryByLabelText('Close rate date range')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Preview email' }));
  await screen.findByTitle('Dashboard report email preview');
  const previewCall = mockFetch.mock.calls.find(([url]) => url === '/api/admin/dashboard-report/preview');
  expect(JSON.parse(previewCall[1].body)).toMatchObject({ reportTimeframe: 'Last month', metricSettings: {} });
});

test('downloads CSV without email recipients', async () => {
  const createObjectURL = jest.fn(() => 'blob:report');
  const revokeObjectURL = jest.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
  const anchorClick = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  mockFetch.mockImplementation(async (url: string) => url === '/api/admin/dashboard-report/csv'
    ? { ok: true, blob: async () => new Blob(['Section,Metric,Value']) }
    : reply({ schedules: [] }));
  render(<DashboardReportBuilder />);
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
  await waitFor(() => expect(anchorClick).toHaveBeenCalled());
  expect(toast.error).not.toHaveBeenCalled();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:report');
  anchorClick.mockRestore();
});

test('does not submit a cleared future window after removing that section', async () => {
  render(<DashboardReportBuilder />);
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  fireEvent.change(screen.getByLabelText('Upcoming closings days'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Remove Upcoming closings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Preview email' }));
  await screen.findByTitle('Dashboard report email preview');
  const previewCall = mockFetch.mock.calls.find(([url]) => url === '/api/admin/dashboard-report/preview');
  expect(JSON.parse(previewCall[1].body)).not.toHaveProperty('upcomingClosingDays');
  expect(toast.error).not.toHaveBeenCalled();
});
