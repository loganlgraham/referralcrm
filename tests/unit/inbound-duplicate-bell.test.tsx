import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NotificationDropdown, type Notification } from '@/components/layout/notification-dropdown';

const mockRouter = { push: jest.fn(), refresh: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));

const originalFetch = global.fetch;
const mockFetch = jest.fn();
const onClose = jest.fn();
const onNotificationsChanged = jest.fn();
const pending: Notification = {
  _id: 'alert',
  type: 'duplicate_referral',
  duplicateReviewId: 'review',
  duplicateStatus: 'pending',
  borrowerName: 'Test Borrower',
  referralId: 'original',
  actorName: 'System',
  actorRole: 'system',
  content: 'Duplicate email received.',
  readAt: null,
  createdAt: new Date().toISOString(),
};

function bell(...notifications: Notification[]) {
  return (
    <NotificationDropdown
      notifications={notifications}
      onClose={onClose}
      onNotificationsChanged={onNotificationsChanged}
      anchorRef={{ current: document.createElement('button') }}
    />
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch.mockReset();
});
afterAll(() => { global.fetch = originalFetch; });

it('keeps review actions separate from opening the original referral and marking it read', async () => {
  render(bell(pending));
  mockFetch.mockResolvedValue({ ok: true });
  fireEvent.click(screen.getByRole('button', { name: /Test Borrower/ }));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/referrals/original'));
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch).toHaveBeenCalledWith('/api/admin/notifications/alert', { method: 'PATCH' });
  expect(onClose).toHaveBeenCalled();
});

it.each(['accept', 'reject'] as const)('submits one %s decision and updates the bell', async (decision) => {
  let finish!: (response: unknown) => void;
  mockFetch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  render(bell({ ...pending, readAt: pending.createdAt }));
  expect(screen.getByText(/counts as a transfer/)).toBeVisible();
  const accept = screen.getByRole('button', { name: 'Accept' });
  const reject = screen.getByRole('button', { name: 'Reject' });
  fireEvent.click(decision === 'accept' ? accept : reject);
  expect(accept).toBeDisabled();
  expect(reject).toBeDisabled();
  fireEvent.click(accept);
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch).toHaveBeenCalledWith('/api/admin/inbound-duplicates/review', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ decision }),
  }));
  finish({ ok: true, json: async () => ({ status: decision + 'ed', referralId: decision === 'accept' ? 'review' : 'original' }) });
  expect(await screen.findByRole('status')).toHaveTextContent(decision === 'accept' ? 'Accepted' : 'Rejected');
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  if (decision === 'accept') {
    expect(screen.getByRole('link', { name: 'Open new referral' })).toHaveAttribute('href', '/referrals/review');
  }
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(onNotificationsChanged).toHaveBeenCalledTimes(1);
});

it('filters pending reviews, refreshes stale decisions, and leaves a reassignment alert non-actionable', async () => {
  const request: Notification = {
    ...pending, _id: 'request', type: 'agent_reassignment_requested', duplicateStatus: undefined,
    content: 'Please reassign this borrower.',
  };
  const { rerender } = render(bell(request, pending));
  fireEvent.click(screen.getByRole('button', { name: 'Review duplicates (1)' }));
  expect(screen.queryByText(request.content)).toBeNull();
  mockFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Review already resolved.' }) });
  fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Review already resolved.');
  expect(onNotificationsChanged).toHaveBeenCalledTimes(1);
  rerender(bell(request, { ...pending, duplicateStatus: 'reassignment_requested' }));
  expect(screen.getByText(request.content)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
});
