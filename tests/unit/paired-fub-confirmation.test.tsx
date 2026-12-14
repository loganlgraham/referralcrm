/** @jest-environment jsdom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StatusChanger } from '@/components/referrals/status-changer';

import {
  PairedFubConfirmationCard,
  fubSendOutcomeMessage,
} from '@/components/referrals/paired-fub-confirmation-toast';

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

describe('Paired status changes', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('offers no manual push in the status card and ignores reselecting Paired', () => {
    global.fetch = jest.fn();
    render(<StatusChanger referralId="ref-1" status="Paired" statuses={['New Lead', 'Paired']} pairedFubEnabled showPreApproval={false} />);
    expect(screen.queryByText('Send to Follow Up Boss')).toBeNull();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Paired' } });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('refreshes the communication card when the Paired request reports a handoff, even if incomplete', async () => {
    const onFubChanged = jest.fn();
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ status: 'Paired', pairedHandoff: { sent: false, message: 'Check FUB.' } }),
    }) as Response);
    render(<StatusChanger referralId="ref-1" status="Active Lead" statuses={['Active Lead', 'Paired']}
      pairedFubEnabled onFubChanged={onFubChanged} showPreApproval={false} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Paired' } });
    await waitFor(() => expect(onFubChanged).toHaveBeenCalledTimes(1));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('saves Paired after a manual send without approving another send (fixture %s)', async (fixtureFubApproval) => {
    const onStatusChanged = jest.fn();
    const posts: string[] = [];
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push(String(url));
      return { ok: true, json: async () => String(url).endsWith('/status') ? { status: 'Paired' } : { attemptStatus: 'success' } } as Response;
    });
    render(
      <StatusChanger referralId="ref-1" status="New Lead" statuses={['New Lead', 'Paired']} pairedFubEnabled
        showPreApproval={false} fixtureFubApproval={fixtureFubApproval} onStatusChanged={onStatusChanged} />
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Paired' } });
    await waitFor(() => expect(onStatusChanged).toHaveBeenCalledWith('Paired', expect.anything()));
    expect(posts).toEqual(['/api/referrals/ref-1/status']);
    expect(global.fetch).toHaveBeenCalledTimes(fixtureFubApproval ? 2 : 1);
    expect(screen.queryByText('Send to Follow Up Boss')).toBeNull();
  });

  it('lets Paired deliver pending contact updates on the server without prompting for a new send', async () => {
    const onFubChanged = jest.fn();
    const calls: string[] = [];
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method || 'GET'} ${url}`);
      const body = String(url).endsWith('/status')
        ? { status: 'Paired', pairedHandoff: { sent: true, message: 'Updated FUB.' } }
        : { attemptStatus: 'success', updates: ['AGIT agent'] };
      return { ok: true, json: async () => body } as Response;
    });
    render(<StatusChanger referralId="ref-1" status="New Lead" statuses={['New Lead', 'Paired']}
      pairedFubEnabled fixtureFubApproval showPreApproval={false} onFubChanged={onFubChanged} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Paired' } });
    await waitFor(() => expect(onFubChanged).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(['GET /api/referrals/ref-1/fub-send', 'POST /api/referrals/ref-1/status']);
    expect(screen.queryByText('Confirm Paired → FUB')).toBeNull();
  });
});

describe('Paired FUB confirmation', () => {
  it('shows the customer, selected manual override, and explicit send action', () => {
    const onChoose = jest.fn();
    render(
      <PairedFubConfirmationCard
        preview={{
          customerName: 'Taylor Client',
          selectedAgentName: 'Manual Agent',
          fubAssigneeName: 'Kristen Truong',
          selectionSource: 'manual',
          mappingState: 'ready',
          existingPersonId: 38620,
          approvalKey: 'approval-key',
          attemptStatus: null,
        }}
        onChoose={onChoose}
      />,
    );

    expect(screen.getByText('Taylor Client')).toBeVisible();
    expect(screen.getByText('Manual Agent')).toBeVisible();
    expect(screen.getByText('Kristen Truong')).toBeVisible();
    expect(screen.getByText('Manual override')).toBeVisible();
    expect(screen.getByText('Existing FUB customer 38620 will be preserved.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Pair and send to FUB' }));
    expect(onChoose).toHaveBeenCalledWith('send');
  });

  it('blocks sending for a missing mapping but allows Paired only', () => {
    const onChoose = jest.fn();
    render(
      <PairedFubConfirmationCard
        preview={{
          customerName: 'Taylor Client',
          selectedAgentName: 'Unmapped Agent',
          selectionSource: 'auto',
          mappingState: 'missing',
          existingPersonId: null,
          approvalKey: 'approval-key',
          attemptStatus: null,
        }}
        onChoose={onChoose}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Pair and send to FUB' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Move to Paired only' }));
    expect(onChoose).toHaveBeenCalledWith('paired_only');
  });

  it('never describes partial or ambiguous results as success', () => {
    expect(fubSendOutcomeMessage('partial_failure', false)).toMatchObject({
      kind: 'error',
    });
    expect(fubSendOutcomeMessage('ambiguous', false)).toMatchObject({
      kind: 'error',
    });
    expect(fubSendOutcomeMessage('success', true)).toMatchObject({
      kind: 'success',
      message: expect.stringContaining('recovered'),
    });
  });
});
