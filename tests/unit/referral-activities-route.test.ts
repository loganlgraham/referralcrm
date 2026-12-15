/** @jest-environment node */

import { GET } from '@/app/api/referrals/[id]/activities/route';
import { getCurrentSession } from '@/lib/auth';
import { canViewReferral } from '@/lib/rbac';
import { Activity } from '@/models/activity';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn(async () => undefined) }));
jest.mock('@/lib/rbac', () => ({ canViewReferral: jest.fn(() => true) }));
jest.mock('@/models/referral', () => ({ Referral: { findById: jest.fn() } }));
jest.mock('@/models/activity', () => ({ Activity: { find: jest.fn() } }));
jest.mock('@/models/user', () => ({ User: { find: jest.fn() } }));

const mockSession = getCurrentSession as jest.MockedFunction<typeof getCurrentSession>;
const mockCanView = canViewReferral as jest.MockedFunction<typeof canViewReferral>;
const mockFindReferral = Referral.findById as jest.Mock;
const mockFindActivity = Activity.find as jest.Mock;

function referralChain(fields: Record<string, unknown> = {}) {
  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.populate = jest.fn(() => chain);
  chain.lean = jest.fn(async () => ({
    assignedAgent: null,
    buySideAgent: null,
    sellSideAgent: null,
    lender: null,
    notes: [],
    org: 'AHA',
    deletedAt: null,
    ...fields,
  }));
  return chain;
}

function statusActivity(content: string, at: number) {
  return {
    _id: String(at), referralId: 'ref-1', actor: 'Agent', channel: 'status', content,
    createdAt: new Date(at),
  };
}

function activityChain(rows: unknown[]) {
  return {
    sort: jest.fn(() => ({
      lean: jest.fn(async () => rows),
    })),
  };
}

describe('GET /api/referrals/[id]/activities', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanView.mockReturnValue(true);
    mockFindReferral.mockReturnValue(referralChain());
    mockFindActivity.mockReturnValue(activityChain([]));
    (User.find as jest.Mock).mockReturnValue({
      select: jest.fn(() => ({ lean: jest.fn(async () => []) })),
    });
  });

  it('returns only status moves to an agent who can open the referral', async () => {
    mockSession.mockResolvedValue({
      expires: '',
      user: { id: 'agent-user', role: 'agent', email: 'agent@example.com' },
    } as never);

    mockFindReferral.mockReturnValue(referralChain({ status: 'Lost', lostReason: 'not_qualified' }));
    mockFindActivity.mockReturnValue(activityChain([statusActivity('Status changed to Lost', 1000)]));
    const response = await GET({} as never, { params: { id: 'ref-1' } });

    expect(response.status).toBe(200);
    expect(mockFindActivity).toHaveBeenCalledWith({ referralId: 'ref-1', channel: 'status' });
    expect((await response.json())[0]).not.toHaveProperty('loss');
  });

  it('shows each loss with its own reason after reopening and losing the referral again', async () => {
    mockSession.mockResolvedValue({ user: { role: 'admin' } } as never);
    mockFindReferral.mockReturnValue(referralChain({
      status: 'Lost',
      lostReason: 'not_qualified',
      lostReasonSource: 'reported',
      audit: [
        { field: 'status', previousValue: 'Paired', newValue: 'Lost', timestamp: new Date(1000) },
        { field: 'lostReason', newValue: 'never_connected', timestamp: new Date(1000) },
        { field: 'status', previousValue: 'Lost', newValue: 'Active Lead', timestamp: new Date(2000) },
        { field: 'lostReason', previousValue: 'never_connected', newValue: null, timestamp: new Date(2000) },
        { field: 'lostReason', newValue: 'not_qualified', timestamp: new Date(3000) },
        { field: 'status', previousValue: 'Under Contract', newValue: 'Lost', timestamp: new Date(3000) },
      ],
    }));
    mockFindActivity.mockReturnValue(activityChain([
      statusActivity('Status changed from Under Contract to Lost', 3100),
      statusActivity('Deal status changed from Under Contract to Terminated', 3050),
      statusActivity('Status changed from Lost to Active Lead', 2100),
      statusActivity('Status changed from Paired to Lost', 1100),
      statusActivity('Status changed to Lost', 500),
    ]));

    const response = await GET({} as never, { params: { id: 'ref-1' } });
    const rows = await response.json();
    expect(rows[0].loss).toEqual({ label: 'Not qualified to buy', current: true, inferred: false });
    expect(rows[1]).not.toHaveProperty('loss');
    expect(rows[2]).not.toHaveProperty('loss');
    expect(rows[3].loss).toEqual({ label: 'Never able to reach the borrower', current: false, inferred: false });
    expect(rows[4].loss.label).toBeNull();
  });

  it('marks an inferred reason only on the current loss when no audit history exists', async () => {
    mockSession.mockResolvedValue({ user: { role: 'admin' } } as never);
    mockFindReferral.mockReturnValue(referralChain({
      status: 'Lost', lostReason: 'never_connected', lostReasonSource: 'inferred',
    }));
    mockFindActivity.mockReturnValue(activityChain([
      statusActivity('Status changed to Lost', 2100),
      statusActivity('Status changed to Lost', 1100),
    ]));

    const response = await GET({} as never, { params: { id: 'ref-1' } });
    const [latest, earlier] = await response.json();
    expect(latest.loss).toEqual({ label: 'Never able to reach the borrower', current: true, inferred: true });
    expect(earlier.loss).toEqual({ label: null, current: false, inferred: false });
  });

  it('can recover a legacy reason from the audit entry that cleared it on reopening', async () => {
    mockSession.mockResolvedValue({ user: { role: 'admin' } } as never);
    mockFindReferral.mockReturnValue(referralChain({
      status: 'Active Lead',
      audit: [
        { field: 'status', previousValue: 'Paired', newValue: 'Lost', timestamp: new Date(1000) },
        { field: 'status', previousValue: 'Lost', newValue: 'Active Lead', timestamp: new Date(2000) },
        { field: 'lostReason', previousValue: 'Moved away', newValue: null, timestamp: new Date(2000) },
      ],
    }));
    mockFindActivity.mockReturnValue(activityChain([statusActivity('Status changed to Lost', 1100)]));

    const response = await GET({} as never, { params: { id: 'ref-1' } });
    expect((await response.json())[0].loss).toEqual({ label: 'Moved away', current: false, inferred: false });
  });

  it('returns the full timeline to an admin', async () => {
    mockSession.mockResolvedValue({
      expires: '',
      user: { id: 'admin-user', role: 'admin', email: 'admin@example.com' },
    } as never);

    const response = await GET({} as never, { params: { id: 'ref-1' } });

    expect(response.status).toBe(200);
    expect(mockFindActivity).toHaveBeenCalledWith({ referralId: 'ref-1' });
  });

  it('hides the timeline from someone who cannot open the referral', async () => {
    mockSession.mockResolvedValue({
      expires: '',
      user: { id: 'agent-user', role: 'agent', email: 'agent@example.com' },
    } as never);
    mockCanView.mockReturnValue(false);

    const response = await GET({} as never, { params: { id: 'ref-1' } });

    expect(response.status).toBe(403);
    expect(mockFindActivity).not.toHaveBeenCalled();
  });
});
