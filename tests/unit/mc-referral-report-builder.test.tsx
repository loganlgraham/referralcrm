import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { toast } from 'sonner';
import { McReferralReportBuilder } from '@/components/forms/mc-referral-report-builder';
import type { McReportSchedule } from '@/lib/mc-referral-report';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const endpoint = '/api/admin/mc-referral-reports';
const recipients = ['Chris Hart', 'Pat Smith', 'Sam Lee', 'Anne Dunn', 'Kim Lane', 'Liz Joy'].map((name, index) => ({
  id: `mc-${index}`, name, email: `mc${index}@example.com`
}));
const paused: McReportSchedule = {
  id: 'schedule-1', name: 'Loan team', cadence: 'monthly', includeMetrics: false,
  mcIds: ['mc-0', 'mc-2'], enabled: false, nextRunAt: '2027-01-01T14:00:00.000Z',
  lastRunAt: '2026-12-01T14:00:00.000Z', lastResult: { sent: 1, skipped: 1, failed: 0 }
};
const originalFetch = global.fetch;
const mockFetch = jest.fn();

function reply(data: unknown) {
  return { ok: true, json: async () => data };
}

function requests(path: string, method = 'POST') {
  return mockFetch.mock.calls.filter(([url, init]) => url === endpoint + path && init?.method === method)
    .map(([, init]) => init.body && JSON.parse(init.body));
}

async function openBuilder(schedules: McReportSchedule[] = []) {
  mockFetch.mockImplementation(async (url: string, init: RequestInit) => {
    if (url === endpoint && !init.method) return reply({ mcs: recipients, schedules });
    if (url === endpoint + '/preview') {
      const { mcId } = JSON.parse(String(init.body));
      return reply({ subject: 'Your update', html: `<h1>Report for ${mcId}</h1>`, empty: mcId === 'mc-2' });
    }
    if (url === endpoint + '/send') {
      const { mcIds } = JSON.parse(String(init.body));
      return reply(mcIds.length === 5 ? { sent: 4, skipped: 1, failed: 0 } : { sent: 0, skipped: 0, failed: 1 });
    }
    return reply({ success: true });
  });
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <McReferralReportBuilder />
    </SWRConfig>
  );
  await screen.findByRole('region', { name: 'MC referral updates' });
}

function selectMc(name: RegExp) {
  fireEvent.click(screen.getByRole('checkbox', { name }));
}

function choose(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

beforeEach(() => {
  mockFetch.mockReset();
  jest.clearAllMocks();
  global.fetch = mockFetch;
  Element.prototype.scrollIntoView = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('previews only the chosen MC and saves the full explicit selection without sending', async () => {
  await openBuilder();
  expect(screen.getByRole('button', { name: 'Preview email' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save schedule' })).toBeDisabled();
  selectMc(/Chris Hart/);
  choose('Search MCs', 'MC1@');
  click('Select all matches');
  expect(screen.queryByRole('checkbox', { name: /Chris Hart/ })).not.toBeInTheDocument();
  expect(within(screen.getByLabelText('Preview for')).getAllByRole('option')).toHaveLength(2);
  choose('Preview for', 'mc-1');
  click('Preview email');
  const frame = await screen.findByTitle('MC email preview for Pat Smith');
  expect(frame).toHaveAttribute('srcdoc', '<h1>Report for mc-1</h1>');
  expect(frame).toHaveAttribute('sandbox', '');
  expect(requests('/preview')).toEqual([{ mcId: 'mc-1', cadence: 'weekly', includeMetrics: true }]);
  expect(requests('')).toHaveLength(0);
  fireEvent.change(screen.getByPlaceholderText('MC referral updates'), { target: { value: ' My team ' } });
  click('Save schedule');
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('MC schedule saved.'));
  expect(requests('')).toEqual([{ name: 'My team', mcIds: ['mc-0', 'mc-1'], cadence: 'weekly', includeMetrics: true }]);
  expect(requests('/send')).toHaveLength(0);
  expect(screen.queryByTitle(/MC email preview/)).not.toBeInTheDocument();
});

test('changing recipients, timing or metrics removes the old preview, including empty previews', async () => {
  await openBuilder();
  click('Select all MCs');
  choose('Preview for', 'mc-2');
  click('Preview email');
  expect(await screen.findByText(/would skip this email/)).toBeVisible();
  choose('Preview for', 'mc-1');
  expect(screen.queryByText(/would skip this email/)).not.toBeInTheDocument();
  click('Preview email');
  await screen.findByTitle('MC email preview for Pat Smith');
  selectMc(/Pat Smith/);
  expect(screen.queryByTitle(/MC email preview/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Preview for')).toHaveValue('mc-0');
  click('Preview email');
  await screen.findByTitle('MC email preview for Chris Hart');
  choose('MC update delivery', 'daily');
  expect(screen.queryByTitle(/MC email preview/)).not.toBeInTheDocument();
  click('Preview email');
  await screen.findByTitle('MC email preview for Chris Hart');
  selectMc(/Include month-to-date/);
  expect(screen.queryByTitle(/MC email preview/)).not.toBeInTheDocument();
  click('Clear selection');
  expect(screen.getByRole('button', { name: 'Save schedule' })).toBeDisabled();
  expect(requests('/send')).toHaveLength(0);
});

test('monthly shows last month’s performance and a failed refresh hides the previous preview', async () => {
  await openBuilder();
  selectMc(/Chris Hart/);
  choose('MC update delivery', 'monthly');
  expect(screen.getByRole('checkbox', { name: /Include last month’s performance/ })).toBeChecked();
  click('Preview email');
  await screen.findByTitle('MC email preview for Chris Hart');
  expect(requests('/preview')).toEqual([{ mcId: 'mc-0', cadence: 'monthly', includeMetrics: true }]);
  mockFetch.mockResolvedValueOnce({ ok: false, text: async () => 'No longer active.' });
  click('Preview email');
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No longer active.'));
  expect(screen.queryByTitle(/MC email preview/)).not.toBeInTheDocument();
  expect(requests('/send')).toHaveLength(0);
});

test('editing a paused schedule keeps its status and explicitly removes unavailable MCs before saving', async () => {
  await openBuilder([{ ...paused, mcIds: [...paused.mcIds, 'inactive'] }]);
  expect(screen.getByText(/1 sent · 1 skipped · 0 failed/)).toBeInTheDocument();
  click('Edit');
  expect(screen.getByText(/This schedule will stay paused/)).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: /Chris Hart/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Include last month’s performance/ })).not.toBeChecked();
  click('Preview email');
  await screen.findByTitle('MC email preview for Chris Hart');
  expect(requests('/preview')).toEqual([{ mcId: 'mc-0', includeMetrics: false, cadence: 'monthly', scheduleId: 'schedule-1' }]);
  selectMc(/Sam Lee/);
  expect(screen.getByRole('button', { name: 'Save schedule changes' })).toBeDisabled();
  click('Remove unavailable MCs');
  click('Save schedule changes');
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('MC schedule updated.'));
  expect(requests('/schedule-1', 'PATCH')).toEqual([{
    name: 'Loan team', cadence: 'monthly', includeMetrics: false, mcIds: ['mc-0']
  }]);
  expect(requests('/send')).toHaveLength(0);
});

test('pauses or resumes by ID and deletes only on confirmation', async () => {
  await openBuilder([paused]);
  click('Resume');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
  expect(requests('/schedule-1', 'PATCH')).toEqual([{ enabled: true }]);
  const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  click('Delete');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
  expect(requests('/schedule-1', 'DELETE')).toHaveLength(0);
  click('Delete');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
  expect(requests('/schedule-1', 'DELETE')).toHaveLength(1);
  expect(confirm).toHaveBeenCalledTimes(2);
});

test('only sends once after confirmation and aggregates sent, skipped and failed totals in bounded batches', async () => {
  await openBuilder();
  click('Select all MCs');
  choose('MC update delivery', 'one-time');
  selectMc(/Include month-to-date/);
  const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  click('Send updates now');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Send updates now' })).toBeEnabled());
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('6 MCs'));
  expect(requests('/send')).toHaveLength(0);
  click('Send updates now');
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('4 sent · 1 skipped · 1 failed'));
  expect(requests('/send')).toEqual([
    { mcIds: ['mc-0', 'mc-1', 'mc-2', 'mc-3', 'mc-4'], includeMetrics: false },
    { mcIds: ['mc-5'], includeMetrics: false }
  ]);
  expect(requests('')).toHaveLength(0);
});
