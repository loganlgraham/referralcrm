import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { StatusChanger } from '@/components/referrals/status-changer';
import { ReferralDeals } from '@/components/referrals/referral-deals';
import { AgentDealsCard } from '@/components/referrals/agent-deals-card';
import type { ReferralPayment } from '@/types/referral-payment';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn(), custom: jest.fn(), dismiss: jest.fn() },
}));

const deal: ReferralPayment = {
  _id: 'test-1',
  status: 'under_contract',
  side: 'buy',
  usedAfc: true,
  closingDate: '2026-08-31T00:00:00.000Z',
};

afterEach(() => {
  jest.clearAllMocks();
});

function renderClosingToast() {
  expect(toast.custom).toHaveBeenCalledTimes(1);
  const [[renderer]] = jest.mocked(toast.custom).mock.calls;
  const { container } = render(renderer(1));
  const prompt = within(container);
  expect(prompt.getByRole('heading', { name: 'Confirm close date' })).toBeInTheDocument();
  expect(prompt.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(container).not.toHaveTextContent(/email|survey|NPS/i);
  return prompt;
}

function setup(currentDeal: ReferralPayment) {
  const onStageChange = jest.fn().mockResolvedValue(true);
  render(
    <AgentDealsCard
      borrowerName="Test Client"
      deals={[currentDeal]}
      onEdit={jest.fn()}
      onStageChange={onStageChange}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Closed' }));
  return onStageChange;
}

describe('Closing confirmation toast', () => {
  it('preserves the exact closing day, explicitly confirms financing, and sends no survey flags', async () => {
    const onStageChange = setup(deal);
    expect(onStageChange).not.toHaveBeenCalled();
    const prompt = renderClosingToast();
    expect(prompt.getByLabelText('Closing date')).toHaveValue('2026-08-31');
    expect(prompt.getByRole('radio', { name: /financing with AFC/ })).toBeChecked();
    fireEvent.click(prompt.getByRole('radio', { name: /another lender/ }));
    fireEvent.click(prompt.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onStageChange).toHaveBeenCalledWith(deal, 'closed', {
      closingDate: '2026-08-31T06:00:00.000Z',
      usedAfc: false,
      usedAfcConfirmedAtClosing: true,
    }));
  });

  it('skips financing for sellers and allows canceling without a write', async () => {
    const onStageChange = setup({ ...deal, side: 'sell' });
    const prompt = renderClosingToast();
    expect(prompt.queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(prompt.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Closed' })).toBeEnabled());
    expect(toast.dismiss).toHaveBeenCalled();
    expect(onStageChange).not.toHaveBeenCalled();
  });

  it('requires a date and a financing answer on purchases', async () => {
    const onStageChange = setup({ ...deal, usedAfc: undefined });
    const prompt = renderClosingToast();
    const confirm = prompt.getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirm);
    expect(toast.dismiss).not.toHaveBeenCalled();
    fireEvent.click(prompt.getByRole('radio', { name: /financing with AFC/ }));
    fireEvent.change(prompt.getByLabelText('Closing date'), { target: { value: '' } });
    fireEvent.click(confirm);
    expect(toast.dismiss).not.toHaveBeenCalled();
    fireEvent.click(prompt.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Closed' })).toBeEnabled());
    expect(onStageChange).not.toHaveBeenCalled();
  });
});

describe('Admin closing actions', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('only updates the deal after the admin confirms a closing date and financing', async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'closed' }) });
    global.fetch = fetchMock;
    const onDealUpdated = jest.fn();
    render(
      <ReferralDeals
        referralId="ref-1"
        deals={[deal]}
        onDealCreated={jest.fn()}
        onDealUpdated={onDealUpdated}
        viewerRole="admin"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Move to Closed' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const prompt = renderClosingToast();
    fireEvent.change(prompt.getByLabelText('Closing date'), { target: { value: '2026-12-10' } });
    fireEvent.click(prompt.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDealUpdated).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/payments');
    expect(JSON.parse(request.body)).toEqual({
      id: deal._id,
      status: 'closed',
      closingDate: '2026-12-10T07:00:00.000Z',
      usedAfc: true,
      usedAfcConfirmedAtClosing: true,
    });
    expect(toast.custom).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each(['create', 'edit'])('confirms the date and financing when saving a closed deal via %s', async (mode) => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'tested-deal', status: 'closed' }) });
    global.fetch = fetchMock;
    const saved = jest.fn();
    render(
      <ReferralDeals
        referralId="ref-1"
        deals={mode === 'create' ? [] : [deal]}
        onDealCreated={saved}
        onDealUpdated={saved}
        referralOrigin="agent"
        viewerRole="admin"
      />
    );
    if (mode === 'create') {
      fireEvent.click(screen.getByRole('button', { name: 'Add deal' }));
    } else {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Deal actions' }), { key: 'Enter' });
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit deal' }));
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'closed' } });
    fireEvent.click(screen.getByRole('button', { name: mode === 'create' ? 'Add closed deal' : 'Mark closed' }));
    const prompt = renderClosingToast();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(prompt.getByLabelText('Closing date'), { target: { value: '2026-12-10' } });
    fireEvent.click(prompt.getByRole('radio', { name: /another lender/ }));
    fireEvent.click(prompt.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/payments');
    expect(request.method).toBe(mode === 'create' ? 'POST' : 'PATCH');
    expect(JSON.parse(request.body)).toMatchObject({
      status: 'closed',
      closingDate: '2026-12-10T07:00:00.000Z',
      usedAfc: false,
      usedAfcConfirmedAtClosing: true,
    });
    expect(request.body).not.toMatch(/sendClosedEmails|sendAgentNpsEmail/);
  });

  it('confirms closing a seller referral from its status track without asking about financing', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'Closed' }) });
    global.fetch = fetchMock;
    const onStatusChanged = jest.fn();
    render(
      <StatusChanger
        referralId="ref-2"
        status="Under Contract"
        side="sell"
        statuses={['Under Contract', 'Closed']}
        mode="track"
        closingDeal={deal}
        includeTerminalStatuses
        showPreApproval={false}
        onStatusChanged={onStatusChanged}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Move to Closed' }));
    const prompt = renderClosingToast();
    expect(prompt.queryByRole('radio')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(prompt.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onStatusChanged).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/referrals/ref-2/status');
    expect(JSON.parse(request.body)).toEqual({
      status: 'Closed',
      side: 'sell',
      source: 'referral_detail',
      terminatedReason: null,
      lostReason: null,
      closingDate: '2026-08-31T06:00:00.000Z',
    });
    expect(toast.custom).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
