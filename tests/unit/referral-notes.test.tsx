import { fireEvent, render, screen } from '@testing-library/react';

import { ReferralNotes } from '@/components/referrals/referral-notes';
import { ReferralTimeline } from '@/components/referrals/referral-timeline';

const mockMutate = jest.fn();
const mockUseSWR = jest.fn();
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
const mockToastCustom = jest.fn();
const mockToastDismiss = jest.fn();

type SwrResponse = {
  data?: unknown;
  error?: unknown;
  isLoading?: boolean;
};

const swrResponses = new Map<string, SwrResponse>();

jest.mock('swr', () => ({
  __esModule: true,
  default: (key: string) =>
    mockUseSWR(key) ??
    {
      data: undefined,
      error: undefined,
      isLoading: false,
    },
  useSWRConfig: () => ({ mutate: mockMutate }),
}));

jest.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    custom: (...args: unknown[]) => mockToastCustom(...args),
    dismiss: (...args: unknown[]) => mockToastDismiss(...args),
  },
}));

describe('ReferralNotes', () => {
  beforeEach(() => {
    swrResponses.clear();
    mockUseSWR.mockImplementation((key: string) => {
      const response = swrResponses.get(key);
      return {
        data: response?.data,
        error: response?.error,
        isLoading: response?.isLoading ?? false,
      };
    });
  });

  afterEach(() => {
    mockMutate.mockReset();
    mockUseSWR.mockReset();
    mockToastSuccess.mockReset();
    mockToastError.mockReset();
    mockToastCustom.mockReset();
    mockToastDismiss.mockReset();
  });

  it('renders only stored notes and ignores stale activity-only note content', () => {
    swrResponses.set('/api/referrals/ref-1/activities', {
      data: [
        {
          _id: 'activity-1',
          actor: 'Admin',
          channel: 'note',
          content: 'Original stale activity note',
          createdAt: '2026-04-01T12:00:00.000Z',
        },
      ],
    });

    render(
      <ReferralNotes
        referralId="ref-1"
        viewerRole="admin"
        initialNotes={[
          {
            id: 'note-1',
            authorName: 'Taylor Admin',
            authorRole: 'admin',
            content: 'Updated stored note',
            createdAt: '2026-04-01T12:05:00.000Z',
          },
        ]}
      />
    );

    expect(screen.getByText('Updated stored note')).toBeInTheDocument();
    expect(screen.queryByText('Original stale activity note')).not.toBeInTheDocument();
    expect(mockUseSWR).not.toHaveBeenCalled();
  });

  it('shows edit for agents but reserves delete for admin-like roles', () => {
    const note = {
      id: 'note-2',
      authorName: 'Jordan Agent',
      authorRole: 'agent',
      content: 'Stored note content',
      createdAt: '2026-04-01T12:00:00.000Z',
    };

    const { rerender } = render(
      <ReferralNotes referralId="ref-2" viewerRole="agent" initialNotes={[note]} />
    );

    expect(screen.getByLabelText('Edit note')).toBeInTheDocument();
    expect(screen.queryByLabelText('Delete note')).not.toBeInTheDocument();

    rerender(<ReferralNotes referralId="ref-2" viewerRole="admin" initialNotes={[note]} />);

    expect(screen.getByLabelText('Edit note')).toBeInTheDocument();
    expect(screen.getByLabelText('Delete note')).toBeInTheDocument();
  });

  it('defaults Email MC off for admin and on for agent when MC email exists', () => {
    const mcContact = { name: 'MC One', email: 'mc@example.com' };

    const { unmount } = render(
      <ReferralNotes
        referralId="ref-email-default-admin"
        viewerRole="admin"
        initialNotes={[]}
        mcContact={mcContact}
        hasAnyPayments={false}
        hasAnyUsedAfcTrue={false}
      />
    );

    expect(screen.getByRole('switch', { name: 'Email MC' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    unmount();

    render(
      <ReferralNotes
        referralId="ref-email-default-agent"
        viewerRole="agent"
        initialNotes={[]}
        mcContact={mcContact}
        hasAnyPayments={false}
        hasAnyUsedAfcTrue={false}
      />
    );

    expect(screen.getByRole('switch', { name: 'Email MC' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(mockToastCustom).not.toHaveBeenCalled();
  });

  it('opens one copy toast when an email switch is turned on', () => {
    render(
      <ReferralNotes
        referralId="ref-cc-toast"
        viewerRole="admin"
        initialNotes={[]}
        agentContact={{ name: 'Avery Agent', email: 'agent@example.com' }}
        adminContacts={[
          { name: 'Ada Admin', email: 'ada@example.com' },
          { name: 'Bea Admin', email: 'bea@example.com' },
        ]}
      />
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Email agent' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Email admin' }));

    expect(mockToastCustom).toHaveBeenCalledTimes(1);
  });

  it('keeps an inferred reason visible once as the matching status is expanded', () => {
    swrResponses.set('/api/referrals/lost/activities', {
      data: [
        ...Array.from({ length: 5 }, (_, index) => ({
          _id: `activity-${index}`,
          actor: 'Admin',
          channel: 'note',
          content: 'A later note',
          createdAt: '2026-04-02T13:00:00.000Z',
        })),
        {
          _id: 'activity-lost',
          actor: 'Agent',
          channel: 'status',
          content: 'Status changed from Paired to Lost',
          createdAt: '2026-04-01T13:00:00.000Z',
          loss: { label: 'Never able to reach the borrower', inferred: true, current: true },
        },
      ],
    });
    render(<ReferralTimeline referralId="lost" currentLostReason="Never able to reach the borrower" inferred />);

    expect(screen.queryByText('Status changed from Paired to Lost')).not.toBeInTheDocument();
    expect(screen.getByText(/Never able to reach the borrower \(inferred\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show all activity/ }));
    const row = screen.getAllByRole('listitem')[5];
    expect(row).toHaveTextContent('Status changed from Paired to Lost');
    expect(row).toHaveTextContent('Never able to reach the borrower (inferred)');
    expect(screen.getAllByText('Lost reason')).toHaveLength(1);
  });

  it('keeps the saved lost reason visible on an import without a status activity', () => {
    swrResponses.set('/api/referrals/import/activities', { data: [] });
    render(<ReferralTimeline referralId="import" currentLostReason="Looking outside our area" />);

    expect(screen.getByText(/Looking outside our area/)).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('shows no stored notes while the timeline still shows note audit entries', () => {
    swrResponses.set('/api/referrals/ref-3/activities', {
      data: [
        {
          _id: 'activity-2',
          actor: 'Admin',
          channel: 'note',
          content: 'Deleted note by Taylor Admin: Old content',
          createdAt: '2026-04-01T13:00:00.000Z',
        },
      ],
    });

    render(
      <>
        <ReferralNotes referralId="ref-3" viewerRole="admin" initialNotes={[]} />
        <ReferralTimeline referralId="ref-3" />
      </>
    );

    expect(screen.getByText('No notes yet')).toBeInTheDocument();
    expect(screen.getByText('Deleted note by Taylor Admin: Old content')).toBeInTheDocument();
  });
});
