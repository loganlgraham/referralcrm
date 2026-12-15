import { sendOnPair } from '@/lib/server/mock-fub-send';
import { sendTransactionalEmail } from '@/lib/email';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { Referral } from '@/models/referral';
import { Payment } from '@/models/payment';
import { Agent } from '@/models/agent';
import { logReferralActivity } from '@/lib/server/activities';
import { createAdminNotifications } from '@/lib/server/notifications';
import { reconcileClosingAdminTasks } from '@/lib/server/closing-task-reconciler';

let postHandler: typeof import('@/app/api/referrals/[id]/status/route').POST;

jest.mock('@/lib/server/mock-fub-send', () => ({ sendOnPair: jest.fn() }));
jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));

jest.mock('next/server', () => {
  class MockNextResponse {
    status: number;
    body: unknown;

    constructor(body: unknown, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
    }

    static json(body: unknown, init?: { status?: number }) {
      return new MockNextResponse(body, init);
    }
  }

  return {
    NextRequest: class {},
    NextResponse: MockNextResponse,
  };
});

jest.mock('@/lib/email', () => ({
  isTransactionalEmailConfigured: () => true,
  sendTransactionalEmail: jest.fn(),
}));

jest.mock('@/lib/auth', () => ({
  getCurrentSession: jest.fn(),
}));

jest.mock('@/lib/mongoose', () => ({
  connectMongo: jest.fn(),
}));

jest.mock('@/models/referral', () => ({
  Referral: {
    findById: jest.fn(),
  },
}));

jest.mock('@/models/payment', () => ({
  Payment: {
    find: jest.fn(),
    findOne: jest.fn(),
    updateMany: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
  },
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    findOne: jest.fn(),
  },
}));

jest.mock('@/lib/rbac', () => ({
  canManageReferral: jest.fn(() => true),
}));

jest.mock('@/lib/server/activities', () => ({
  logReferralActivity: jest.fn(),
}));

jest.mock('@/lib/server/audit', () => ({
  resolveAuditActorId: jest.fn(() => 'actor-1'),
}));

jest.mock('@/utils/location', () => ({
  inferStateFromPostalCode: jest.fn(async () => null),
}));

jest.mock('@/lib/server/notifications', () => ({
  createAdminNotifications: jest.fn(),
}));

jest.mock('@/lib/server/update-request-response', () => ({
  maybeNotifyAdminsOnUpdateRequestResponse: jest.fn(),
}));

jest.mock('@/lib/server/admin-task-reconciler', () => ({
  generateAndReconcileAdminTasks: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/server/closing-task-reconciler', () => ({
  reconcileClosingAdminTasks: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/server/auto-update-reminders', () => ({
  hasAhaOosAgentAttached: jest.fn(() => false),
}));

const mockedGetCurrentSession = getCurrentSession as jest.MockedFunction<typeof getCurrentSession>;
const mockedConnectMongo = connectMongo as jest.MockedFunction<typeof connectMongo>;
const mockedReferralFindById = Referral.findById as jest.Mock;
const mockedPaymentFind = Payment.find as jest.Mock;
const mockedPaymentFindOne = Payment.findOne as jest.Mock;
const mockedPaymentExists = Payment.exists as jest.Mock;
const mockedPaymentUpdateMany = Payment.updateMany as jest.Mock;
const mockedPaymentCreate = Payment.create as jest.Mock;
const mockedAgentFindOne = Agent.findOne as jest.Mock;
const mockedLogReferralActivity = logReferralActivity as jest.MockedFunction<typeof logReferralActivity>;
const mockedReconcileClosingAdminTasks = jest.mocked(reconcileClosingAdminTasks);
const mockedCreateAdminNotifications = createAdminNotifications as jest.MockedFunction<
  typeof createAdminNotifications
>;

const makeRequest = (body: Record<string, unknown>) =>
  ({
    json: async () => body,
  } as any);

const makeReferralDoc = () => {
  const referralDoc: any = {
    _id: { toString: () => 'ref-1' },
    status: 'Active Lead',
    statusLastUpdated: new Date('2026-03-01T10:00:00.000Z'),
    deletedAt: null,
    assignedAgent: { userId: 'agent-1', ahaDesignation: 'AHA' },
    buySideAgent: null,
    sellSideAgent: null,
    lender: null,
    org: 'org-1',
    origin: 'admin',
    audit: [],
    sla: {},
    save: jest.fn().mockResolvedValue(undefined),
    markModified: jest.fn(),
  };

  referralDoc.populate = jest.fn().mockReturnValue(referralDoc);
  return referralDoc;
};

const makeLatestDealDoc = () => ({
  _id: { toString: () => 'pay-1' },
  status: 'under_contract',
  terminatedReason: null,
  expectedAmountCents: 0,
  receivedAmountCents: 0,
  agentAttribution: 'AHA',
  usedAfc: false,
  usedAssignedAgent: true,
  createdAt: new Date('2026-03-10T10:00:00.000Z'),
  updatedAt: new Date('2026-03-10T10:00:00.000Z'),
  save: jest.fn().mockResolvedValue(undefined),
  toObject() {
    return { ...this };
  },
});

/** Matches Payment.findOne().sort().select().lean(), .sort().lean(), and await .sort() */
function mockPaymentFindOneChain(latestDealForAwaitOnSort: unknown) {
  mockedPaymentFindOne.mockReturnValue({
    sort: jest.fn(() => {
      const afterSort: Record<string, unknown> = {
        select: jest.fn(() => ({
          lean: jest.fn(() => Promise.resolve(null)),
        })),
        lean: jest.fn(() => Promise.resolve(null)),
      };
      afterSort.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve(latestDealForAwaitOnSort).then(onFulfilled, onRejected);
      afterSort.catch = (onRejected: (e: unknown) => unknown) =>
        Promise.resolve(latestDealForAwaitOnSort).catch(onRejected);
      return afterSort;
    }),
  });
}

/** Matches Payment.find().select().lean() used to snapshot fees before referral-wide zeroing. */
function mockDealsBeforeTermination(deals: Array<{ _id: string; expectedAmountCents: number }>) {
  mockedPaymentFind.mockReturnValue({
    select: jest.fn(() => ({
      lean: jest.fn(() => Promise.resolve(deals)),
    })),
  });
}

const mockCurrentAgent = (agentId: string | null) => {
  mockedAgentFindOne.mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(agentId ? { _id: agentId } : null),
    }),
  });
};

describe('Referral status route table-driven deal status sync', () => {
  beforeAll(async () => {
    ({ POST: postHandler } = await import('@/app/api/referrals/[id]/status/route'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockedConnectMongo.mockResolvedValue(undefined as any);
    mockedGetCurrentSession.mockResolvedValue({
      user: { id: 'agent-1', role: 'agent', name: 'Agent User', email: 'agent@example.com' },
    } as any);
    mockCurrentAgent('agent-db-1');
    mockedPaymentExists.mockResolvedValue(true);
    mockDealsBeforeTermination([]);
  });

  it('queues only changed buyer progress even when the sale keeps the referral Closed', async () => {
    const doc = makeReferralDoc();
    Object.assign(doc, {
      clientType: 'Both', status: 'Closed', sellStatus: 'Closed', buyStatus: 'Paired', buySideAgent: 'agent-db-1',
    });
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const update = () => postHandler(makeRequest({ status: 'Active Lead', side: 'buy' }), { params: { id: 'ref-1' } });
    expect((await update()).status).toBe(200);
    expect(doc).toMatchObject({ status: 'Closed', buyStatus: 'Active Lead' });
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
    expect(jest.mocked(queueFubBuyerStage).mock.invocationCallOrder[0]).toBeGreaterThan(doc.save.mock.invocationCallOrder[0]);
    expect((await update()).status).toBe(200);
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(1);
  });

  it('lets a dual-assigned agent update both sides while keeping the buyer loss reason independent', async () => {
    const doc = makeReferralDoc();
    Object.assign(doc, {
      clientType: 'Both', sellStatus: 'Active Lead', buyStatus: 'Active Lead',
      buySideAgent: { _id: 'agent-db-1' }, sellSideAgent: { _id: 'agent-db-1' },
    });
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const lose = (side: string, lostReason: string) =>
      postHandler(makeRequest({ status: 'Lost', side, lostReason }), { params: { id: 'ref-1' } });
    expect((await lose('buy', 'never_connected')).status).toBe(200);
    expect(doc).toMatchObject({ status: 'Active Lead', buyStatus: 'Lost', buyLostReason: 'never_connected' });
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(1);
    expect((await lose('sell', 'duplicate_or_invalid')).status).toBe(200);
    expect(doc).toMatchObject({ status: 'Lost', lostReason: 'duplicate_or_invalid', buyLostReason: 'never_connected' });
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(1);
    expect((await lose('buy', 'duplicate_or_invalid')).status).toBe(200);
    expect(doc.buyLostReason).toBe('duplicate_or_invalid');
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(2);
  });

  it('blocks the seller’s agent from changing a buyer status', async () => {
    const doc = makeReferralDoc();
    Object.assign(doc, {
      clientType: 'Both', buySideAgent: 'other-agent', sellSideAgent: 'agent-db-1', assignedAgent: 'agent-db-1',
    });
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const response = await postHandler(makeRequest({ side: 'buy', status: 'Active Lead' }), { params: { id: 'ref-1' } });
    expect(response.status).toBe(403);
    expect(doc.save).not.toHaveBeenCalled();
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('clears buyer contact attempts only when entering Paired', async () => {
    const doc = makeReferralDoc();
    Object.assign(doc, { clientType: 'Buyer', buyStatus: 'Active Lead', buyContactAttempted: true });
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const pair = () => postHandler(makeRequest({ status: 'Paired', side: 'buy' }), { params: { id: 'ref-1' } });
    expect((await pair()).status).toBe(200);
    expect(doc.buyContactAttempted).toBe(false);
    doc.buyContactAttempted = true;
    expect((await pair()).status).toBe(200);
    expect(doc.buyContactAttempted).toBe(true);
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(1);
  });

  it('rejects a sale contract submitted as a purchase before changing either side', async () => {
    const doc = makeReferralDoc();
    doc.clientType = 'Both';
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const response = await postHandler(makeRequest({
      status: 'Under Contract', side: 'buy',
      contractDetails: {
        propertyAddress: '123 Main St', propertyCity: 'Denver', propertyState: 'CO', propertyPostalCode: '80202',
        contractPrice: 450000, agentCommissionPercentage: 3, referralFeePercentage: 25, dealSide: 'sell',
      },
    }), { params: { id: 'ref-1' } });
    expect(response.status).toBe(422);
    expect(doc.save).not.toHaveBeenCalled();
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('persists referral status and updates latest deal to closed for agent table source', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);

    const latestDeal = makeLatestDealDoc();
    mockPaymentFindOneChain(latestDeal);

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_table' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Closed');
    expect(referralDoc.buyStatus).toBe('Closed');
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
    expect(referralDoc.status).toBe('Closed');
    expect(referralDoc.save).toHaveBeenCalled();
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
    expect(mockedPaymentFindOne).toHaveBeenCalledWith({
      referralId: referralDoc._id,
      usedAssignedAgent: true,
      agentAttribution: { $ne: 'OUTSIDE_AGENT' },
      agentId: 'agent-db-1',
      side: 'buy',
    });
    expect(latestDeal.status).toBe('closed');
    expect(latestDeal.save).toHaveBeenCalled();
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith(
      expect.objectContaining({ newlyClosed: true, paymentId: 'pay-1' })
    );
    expect(mockedLogReferralActivity).toHaveBeenCalled();
  });

  it('ignores retired survey controls when closing a deal from the agent list', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);
    const latestDeal = makeLatestDealDoc();
    mockPaymentFindOneChain(latestDeal);
    const closingDate = '2026-03-09T06:00:00.000Z';

    const response = await postHandler(makeRequest({
      status: 'Closed',
      source: 'referral_table',
      closingDate,
      usedAfc: false,
      sendClosedEmails: true,
      sendAgentNpsEmail: true,
    }), { params: { id: 'ref-1' } });

    expect(response.status).toBe(200);
    expect(latestDeal).toMatchObject({
      status: 'closed',
      closingDate: new Date(closingDate),
      usedAfc: false,
      usedAfcAtClosing: false,
    });
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('passes terminatedReason to latest deal and persists referral status', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);

    const latestDeal = makeLatestDealDoc();
    mockPaymentFindOneChain(latestDeal);

    const response: any = await postHandler(
      makeRequest({
        status: 'Terminated',
        source: 'referral_table',
        terminatedReason: 'inspection',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Active Lead');
    expect(referralDoc.buyStatus).toBe('Terminated');
    expect(referralDoc.status).toBe('Active Lead');
    expect(referralDoc.save).toHaveBeenCalled();
    expect(latestDeal.status).toBe('terminated');
    expect(latestDeal.terminatedReason).toBe('inspection');
    expect(latestDeal.save).toHaveBeenCalled();
  });

  it('terminates attributed deal and keeps referral Active Lead when terminateDeal is true', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    referralDoc.estPurchasePriceCents = 50000000;
    referralDoc.referralFeeDueCents = 375000;
    mockedReferralFindById.mockReturnValue(referralDoc);

    const latestDeal = makeLatestDealDoc();
    latestDeal.expectedAmountCents = 375000;
    mockPaymentFindOneChain(latestDeal);

    const response: any = await postHandler(
      makeRequest({
        status: 'Active Lead',
        source: 'referral_table',
        terminateDeal: true,
        terminatedReason: 'financing',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Active Lead');
    expect(referralDoc.buyStatus).toBe('Active Lead');
    expect(referralDoc.status).toBe('Active Lead');
    expect(referralDoc.estPurchasePriceCents).toBe(50000000);
    expect(referralDoc.referralFeeDueCents).toBe(375000);
    expect(latestDeal.status).toBe('terminated');
    expect(latestDeal.terminatedReason).toBe('financing');
    expect(latestDeal.expectedAmountCents).toBe(0);
    expect(latestDeal.save).toHaveBeenCalled();
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('terminates attributed deal and moves referral to Lost when terminateDeal is true', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    referralDoc.autoUpdateRemindersEnabled = true;
    referralDoc.estPurchasePriceCents = 50000000;
    referralDoc.referralFeeDueCents = 375000;
    mockedReferralFindById.mockReturnValue(referralDoc);

    const latestDeal = makeLatestDealDoc();
    latestDeal.expectedAmountCents = 375000;
    mockPaymentFindOneChain(latestDeal);

    const response: any = await postHandler(
      makeRequest({
        status: 'Lost',
        source: 'referral_table',
        terminateDeal: true,
        terminatedReason: 'changed_mind',
        lostReason: 'no_longer_buying',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Lost');
    expect(referralDoc.buyStatus).toBe('Lost');
    expect(referralDoc.status).toBe('Lost');
    expect(referralDoc.estPurchasePriceCents).toBe(0);
    expect(referralDoc.referralFeeDueCents).toBe(0);
    expect(referralDoc.autoUpdateRemindersEnabled).toBe(false);
    expect(latestDeal.status).toBe('terminated');
    expect(latestDeal.terminatedReason).toBe('changed_mind');
    expect(latestDeal.expectedAmountCents).toBe(0);
    expect(latestDeal.save).toHaveBeenCalled();
    expect(mockedPaymentUpdateMany).toHaveBeenCalled();
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('terminates attributed deal and parks referral In Communication when terminateDeal is true', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    referralDoc.estPurchasePriceCents = 50000000;
    referralDoc.referralFeeDueCents = 375000;
    referralDoc.autoUpdateRemindersEnabled = true;
    mockedReferralFindById.mockReturnValue(referralDoc);

    const latestDeal = makeLatestDealDoc();
    latestDeal.expectedAmountCents = 375000;
    mockPaymentFindOneChain(latestDeal);

    const response: any = await postHandler(
      makeRequest({
        status: 'In Communication',
        source: 'referral_table',
        terminateDeal: true,
        terminatedReason: 'appraisal',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('In Communication');
    expect(referralDoc.buyStatus).toBe('In Communication');
    expect(referralDoc.status).toBe('In Communication');
    expect(referralDoc.estPurchasePriceCents).toBe(50000000);
    expect(referralDoc.referralFeeDueCents).toBe(375000);
    expect(referralDoc.autoUpdateRemindersEnabled).toBe(true);
    expect(latestDeal.status).toBe('terminated');
    expect(latestDeal.terminatedReason).toBe('appraisal');
    expect(latestDeal.expectedAmountCents).toBe(0);
    expect(latestDeal.save).toHaveBeenCalled();
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('updates only the current agent-owned deal when multiple deals exist', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);

    const agentOwnedDeal = { ...makeLatestDealDoc(), _id: { toString: () => 'pay-agent' } };
    const otherAgentDeal = { ...makeLatestDealDoc(), _id: { toString: () => 'pay-other' } };
    mockedPaymentFindOne.mockImplementation((query: any) => {
      const deal = query.agentId === 'agent-db-1' ? agentOwnedDeal : otherAgentDeal;
      return {
        sort: jest.fn(() => {
          const afterSort: Record<string, unknown> = {
            select: jest.fn(() => ({
              lean: jest.fn(() => Promise.resolve(null)),
            })),
            lean: jest.fn(() => Promise.resolve(null)),
          };
          afterSort.then = (onFulfilled: (v: unknown) => unknown) => Promise.resolve(deal).then(onFulfilled);
          afterSort.catch = (onRejected: (e: unknown) => unknown) => Promise.resolve(deal).catch(onRejected);
          return afterSort;
        }),
      };
    });

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_table' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(agentOwnedDeal.status).toBe('closed');
    expect(agentOwnedDeal.save).toHaveBeenCalled();
    expect(otherAgentDeal.status).toBe('under_contract');
    expect(otherAgentDeal.save).not.toHaveBeenCalled();
  });

  it('returns an error when close is requested and agent has no mapped agent record', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockCurrentAgent(null);

    const latestDeal = makeLatestDealDoc();

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_table' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(409);
    expect(mockedPaymentFindOne).not.toHaveBeenCalled();
    expect(response.body.currentStatus).toBe('Closed');
    expect(response.body.error.message).toContain('agent profile could not be resolved');
    expect(latestDeal.status).toBe('under_contract');
    expect(latestDeal.save).not.toHaveBeenCalled();
  });

  it('moves referral to Lost and returns error when only unassigned/outside-agent deal is found', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockReturnValue(referralDoc);

    const unassignedDeal = {
      ...makeLatestDealDoc(),
      usedAssignedAgent: false,
      agentAttribution: 'OUTSIDE_AGENT',
    };

    mockedPaymentFindOne.mockImplementation((query: any) => {
      const responseForAwait =
        Array.isArray(query?.$or) && query.$or.length > 0 ? unassignedDeal : null;
      return {
        sort: jest.fn(() => {
          const afterSort: Record<string, unknown> = {
            select: jest.fn(() => ({
              lean: jest.fn(() => Promise.resolve(null)),
            })),
            lean: jest.fn(() => Promise.resolve(null)),
          };
          afterSort.then = (onFulfilled: (v: unknown) => unknown) =>
            Promise.resolve(responseForAwait).then(onFulfilled);
          afterSort.catch = (onRejected: (e: unknown) => unknown) =>
            Promise.resolve(responseForAwait).catch(onRejected);
          return afterSort;
        }),
      };
    });

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_table' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(409);
    expect(response.body.currentStatus).toBe('Lost');
    expect(response.body.error.code).toBe('deal_unassigned');
    expect(referralDoc.buyStatus).toBe('Lost');
    expect(referralDoc.status).toBe('Lost');
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('keeps the other side active when an unassigned deal only loses one side', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Both';
    referralDoc.sellStatus = 'Active Lead';
    referralDoc.buySideAgent = { _id: 'agent-db-1' };
    mockedReferralFindById.mockReturnValue(referralDoc);

    const unassignedDeal = {
      ...makeLatestDealDoc(),
      usedAssignedAgent: false,
      agentAttribution: 'OUTSIDE_AGENT',
    };

    mockedPaymentFindOne.mockImplementation((query: any) => {
      const responseForAwait =
        Array.isArray(query?.$or) && query.$or.length > 0 ? unassignedDeal : null;
      return {
        sort: jest.fn(() => {
          const afterSort: Record<string, unknown> = {
            select: jest.fn(() => ({
              lean: jest.fn(() => Promise.resolve(null)),
            })),
            lean: jest.fn(() => Promise.resolve(null)),
          };
          afterSort.then = (onFulfilled: (v: unknown) => unknown) =>
            Promise.resolve(responseForAwait).then(onFulfilled);
          afterSort.catch = (onRejected: (e: unknown) => unknown) =>
            Promise.resolve(responseForAwait).catch(onRejected);
          return afterSort;
        }),
      };
    });

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_table' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(409);
    expect(response.body.currentStatus).toBe('Lost');
    expect(referralDoc.buyStatus).toBe('Lost');
    expect(referralDoc.sellStatus).toBe('Active Lead');
    expect(referralDoc.status).toBe('Active Lead');
    expect(referralDoc.buyLostReason).toBeNull();
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
  });

  it('notifies admins when an agent persists a referral status change', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(makeRequest({ status: 'Lost', lostReason: 'chose_other_agent_postcontact' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalled();
  });

  it('records the reported lost reason and audits it', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(
      makeRequest({ status: 'Lost', lostReason: 'already_had_agent' }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(referralDoc.lostReason).toBe('already_had_agent');
    expect(referralDoc.lostReasonSource).toBe('reported');
    expect(referralDoc.audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'lostReason', newValue: 'already_had_agent' }),
      ])
    );
  });

  it('clears the lost reason when a lost referral is reopened', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    referralDoc.status = 'Lost';
    referralDoc.buyStatus = 'Lost';
    referralDoc.lostReason = 'never_connected';
    referralDoc.buyLostReason = 'never_connected';
    referralDoc.lostReasonSource = 'reported';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(makeRequest({ status: 'In Communication' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(referralDoc.lostReason).toBeNull();
    expect(referralDoc.buyLostReason).toBeNull();
    expect(referralDoc.lostReasonSource).toBeNull();
  });

  it.each(['referral_table', 'referral_detail'])('sends a manual AHA assignment after saving Paired from %s', async source => {
    const doc = makeReferralDoc();
    const agentId = 'cccccccccccccccccccccccc';
    Object.assign(doc, { org: 'AFC', clientType: 'Buyer', buySideAgent: { _id: agentId, ahaDesignation: 'AHA' } });
    const session = { user: { id: 'admin-1', role: 'admin' } };
    mockedGetCurrentSession.mockResolvedValueOnce(session as any);
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    (sendOnPair as jest.Mock).mockImplementationOnce(async () => {
      expect(doc.save).toHaveBeenCalled();
      return { sent: true, message: 'Paired and sent to Follow Up Boss.' };
    });
    const response: any = await postHandler(makeRequest({ status: 'Paired', source }), { params: { id: 'ref-1' } });
    expect(response.body).toMatchObject({ status: 'Paired', pairedHandoff: { sent: true } });
    expect(sendOnPair).toHaveBeenCalledWith('ref-1', session, agentId);
  });

  it.each([
    { origin: 'admin', channel: 'AHA_OOS', designation: 'AHA' },
    { origin: 'admin', channel: 'AHA', designation: 'AHA_OOS' },
    { origin: 'agent', channel: null, designation: 'AGIT' },
  ])('sends a $designation assignment after saving Paired on a $channel intake from $origin', async ({ origin, channel, designation }) => {
    const doc = makeReferralDoc();
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: 'admin-1', role: 'admin' } };
    Object.assign(doc, { org: 'AHA', origin, clientType: 'Buyer', inboundEmail: channel ? { channel } : null,
      buySideAgent: { _id: agentId, ahaDesignation: designation } });
    mockedGetCurrentSession.mockResolvedValueOnce(session as any);
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    (sendOnPair as jest.Mock).mockResolvedValueOnce({ sent: true, message: 'Paired and sent to Follow Up Boss.' });
    const response: any = await postHandler(makeRequest({ status: 'Paired' }), { params: { id: 'ref-1' } });
    expect(response.body).toMatchObject({ status: 'Paired', pairedHandoff: { sent: true } });
    expect(sendOnPair).toHaveBeenCalledWith('ref-1', session, agentId);
  });

  it.each([
    { status: 'Paired', designation: 'AHA', type: 'Buyer', side: 'buy' },
    { status: 'New Lead', designation: null, type: 'Buyer', side: 'buy' },
    { status: 'New Lead', designation: 'AGIT', type: 'Both', side: 'sell' },
  ])('does not trigger a send from $status for $type $side with $designation', async ({ status, designation, type, side }) => {
    const doc = makeReferralDoc();
    Object.assign(doc, { status, buyStatus: status, sellStatus: status, clientType: type,
      inboundEmail: { channel: 'AHA' }, buySideAgent: { _id: 'cccccccccccccccccccccccc', ahaDesignation: designation } });
    mockedGetCurrentSession.mockResolvedValueOnce({ user: { id: 'admin-1', role: 'admin' } } as any);
    mockedReferralFindById.mockReturnValue(doc);
    mockPaymentFindOneChain(null);
    const response = await postHandler(makeRequest({ status: 'Paired', side }), { params: { id: 'ref-1' } });
    expect(response.status).toBe(200);
    expect(sendOnPair).not.toHaveBeenCalled();
  });

  it('does not notify admins when an admin persists a referral status change', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(makeRequest({ status: 'Lost', lostReason: 'chose_other_agent_postcontact' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).not.toHaveBeenCalled();
  });

  it('allows admin to set referral status to Closed', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_detail' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Closed');
    expect(referralDoc.buyStatus).toBe('Closed');
    expect(referralDoc.status).toBe('Closed');
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('allows admin to set referral status to Terminated', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(
      makeRequest({ status: 'Terminated', source: 'referral_detail', terminatedReason: 'inspection' }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Terminated');
    expect(referralDoc.buyStatus).toBe('Terminated');
    expect(referralDoc.status).toBe('Terminated');
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('notifies admins when an admin moves a referral to Under Contract', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.borrower = { name: 'Jane Borrower' };
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockedPaymentUpdateMany.mockResolvedValue({ acknowledged: true });
    mockPaymentFindOneChain(null);
    mockedPaymentCreate.mockResolvedValue({
      _id: { toString: () => 'pay-created-1' },
      status: 'under_contract',
      expectedAmountCents: 1000,
      toObject: () => ({ _id: 'pay-created-1', status: 'under_contract', expectedAmountCents: 1000 }),
    });

    const response: any = await postHandler(
      makeRequest({
        status: 'Under Contract',
        source: 'referral_table',
        side: 'buy',
        contractDetails: {
          propertyAddress: '123 Main St',
          propertyCity: 'Denver',
          propertyState: 'CO',
          propertyPostalCode: '80014',
          contractPrice: 450000,
          agentCommissionPercentage: 3,
          referralFeePercentage: 25,
          dealSide: 'buy',
        },
        createNewDeal: false,
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'status_change',
        borrowerName: 'Jane Borrower',
        content: expect.stringContaining('Under Contract'),
      })
    );
  });

  it('notifies admins when an MC persists a referral status change', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'mc-1', role: 'mc', name: 'MC User', email: 'mc@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(makeRequest({ status: 'Lost', lostReason: 'chose_other_agent_postcontact' }), {
      params: { id: 'ref-1' },
    });

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalled();
  });

  it('coerces side to sell for a Seller referral even when the client sends side="buy"', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Seller';
    // Simulate the bug trigger: UI sends the default buy-side dealSide.
    referralDoc.dealSide = 'buy';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(
      makeRequest({
        status: 'Lost',
        source: 'referral_detail',
        side: 'buy',
        lostReason: 'chose_other_agent_postcontact',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(referralDoc.sellStatus).toBe('Lost');
    expect(referralDoc.buyStatus).toBeUndefined();
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
    expect(referralDoc.status).toBe('Lost');
    expect(response.body.status).toBe('Lost');
    expect(response.body.side).toBe('sell');
    expect(referralDoc.save).toHaveBeenCalled();
  });

  it('coerces side to sell for a Seller referral when no side is sent', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Seller';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(
      makeRequest({
        status: 'Lost',
        source: 'referral_detail',
        lostReason: 'chose_other_agent_postcontact',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(referralDoc.sellStatus).toBe('Lost');
    expect(referralDoc.buyStatus).toBeUndefined();
    expect(referralDoc.status).toBe('Lost');
    expect(response.body.side).toBe('sell');
  });

  it('coerces side to buy for a Buyer referral even when the client sends side="sell"', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
    } as any);
    const referralDoc = makeReferralDoc();
    referralDoc.clientType = 'Buyer';
    referralDoc.dealSide = 'sell';
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockPaymentFindOneChain(null);

    const response: any = await postHandler(
      makeRequest({
        status: 'Lost',
        source: 'referral_detail',
        side: 'sell',
        lostReason: 'chose_other_agent_postcontact',
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(referralDoc.buyStatus).toBe('Lost');
    expect(referralDoc.sellStatus).toBeUndefined();
    expect(referralDoc.status).toBe('Lost');
    expect(response.body.side).toBe('buy');
  });

  it('creates a side-scoped under-contract deal using the side agent', async () => {
    const referralDoc = makeReferralDoc();
    referralDoc.buySideAgent = { _id: 'buy-agent-db' };
    referralDoc.sellSideAgent = { _id: 'sell-agent-db' };
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockedPaymentUpdateMany.mockResolvedValue({ acknowledged: true });
    mockPaymentFindOneChain(null);
    mockedPaymentCreate.mockResolvedValue({
      _id: { toString: () => 'pay-created-1' },
      status: 'under_contract',
      expectedAmountCents: 1000,
      toObject: () => ({ _id: 'pay-created-1', status: 'under_contract', expectedAmountCents: 1000 }),
    });

    const response: any = await postHandler(
      makeRequest({
        status: 'Under Contract',
        source: 'referral_table',
        side: 'sell',
        contractDetails: {
          propertyAddress: '123 Main St',
          propertyCity: 'Denver',
          propertyState: 'CO',
          propertyPostalCode: '80014',
          contractPrice: 450000,
          agentCommissionPercentage: 3,
          referralFeePercentage: 25,
          dealSide: 'sell',
        },
        createNewDeal: false,
      }),
      { params: { id: 'ref-1' } }
    );

    expect(response.status).toBe(200);
    expect(mockedPaymentUpdateMany).toHaveBeenCalledWith(
      { referralId: referralDoc._id, status: 'under_contract', side: 'sell' },
      expect.any(Object)
    );
    expect(mockedPaymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        side: 'sell',
        agentId: 'sell-agent-db',
      })
    );
  });

  it('reconciles a new sell-side deal when the other side keeps the overall referral Closed', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User' },
    } as any);
    const referralDoc = makeReferralDoc();
    Object.assign(referralDoc, {
      clientType: 'Both',
      status: 'Closed',
      buyStatus: 'Closed',
      sellStatus: 'Active Lead',
      buySideAgent: { _id: 'buy-agent-db' },
      sellSideAgent: { _id: 'sell-agent-db' },
    });
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockedPaymentCreate.mockResolvedValue({
      toObject: () => ({ _id: 'new-sell-deal', status: 'under_contract', side: 'sell' }),
    });

    const response = await postHandler(makeRequest({
      status: 'Under Contract',
      side: 'sell',
      createNewDeal: true,
      contractDetails: {
        propertyAddress: '123 Main St',
        propertyCity: 'Denver',
        propertyState: 'CO',
        propertyPostalCode: '80014',
        contractPrice: 450000,
        agentCommissionPercentage: 3,
        referralFeePercentage: 25,
        dealSide: 'sell',
      },
    }), { params: { id: 'ref-1' } });

    expect(response.status).toBe(200);
    expect(referralDoc.status).toBe('Closed');
    expect(referralDoc.sellStatus).toBe('Under Contract');
    expect(mockedPaymentCreate).toHaveBeenCalledWith(expect.objectContaining({ side: 'sell' }));
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith({
      referralId: 'ref-1',
      paymentId: 'new-sell-deal',
      newlyClosed: false,
      actorId: 'admin-1',
    });
    expect(mockedReconcileClosingAdminTasks.mock.invocationCallOrder[0]).toBeGreaterThan(
      referralDoc.save.mock.invocationCallOrder[0]
    );
  });

  describe('lost referral fee snapshot on termination', () => {
    const asAdmin = () =>
      mockedGetCurrentSession.mockResolvedValueOnce({
        user: { id: 'admin-1', role: 'admin', name: 'Admin User', email: 'admin@example.com' },
      } as any);

    it('admin Terminated saves the fee read before the referral-wide fee reset', async () => {
      asAdmin();
      const referralDoc = makeReferralDoc();
      referralDoc.clientType = 'Buyer';
      mockedReferralFindById.mockReturnValue(referralDoc);
      // The deal is re-read after updateMany has already zeroed its fee in the database.
      const latestDeal: any = makeLatestDealDoc();
      latestDeal.expectedAmountCents = 0;
      mockPaymentFindOneChain(latestDeal);
      mockDealsBeforeTermination([{ _id: 'pay-1', expectedAmountCents: 412_500 }]);

      const response: any = await postHandler(
        makeRequest({ status: 'Terminated', source: 'referral_detail', terminatedReason: 'inspection' }),
        { params: { id: 'ref-1' } }
      );

      expect(response.status).toBe(200);
      expect(mockedPaymentFind).toHaveBeenCalledWith({
        referralId: referralDoc._id,
        status: { $ne: 'terminated' },
      });
      expect(mockedPaymentFind.mock.invocationCallOrder[0]).toBeLessThan(
        mockedPaymentUpdateMany.mock.invocationCallOrder[0]
      );
      expect(latestDeal.status).toBe('terminated');
      expect(latestDeal.terminatedExpectedAmountCents).toBe(412_500);
      expect(latestDeal.terminatedAt).toBeInstanceOf(Date);
      expect(latestDeal.save).toHaveBeenCalled();
    });

    it('agent terminateDeal to Lost saves the fee before clearing the fee due', async () => {
      const referralDoc = makeReferralDoc();
      referralDoc.clientType = 'Buyer';
      referralDoc.referralFeeDueCents = 375_000;
      mockedReferralFindById.mockReturnValue(referralDoc);
      const latestDeal: any = makeLatestDealDoc();
      latestDeal.expectedAmountCents = 0;
      mockPaymentFindOneChain(latestDeal);
      mockDealsBeforeTermination([{ _id: 'pay-1', expectedAmountCents: 375_000 }]);

      const response: any = await postHandler(
        makeRequest({
          status: 'Lost',
          source: 'referral_table',
          terminateDeal: true,
          terminatedReason: 'financing',
          lostReason: 'no_longer_buying',
        }),
        { params: { id: 'ref-1' } }
      );

      expect(response.status).toBe(200);
      expect(latestDeal.status).toBe('terminated');
      expect(latestDeal.expectedAmountCents).toBe(0);
      expect(latestDeal.terminatedExpectedAmountCents).toBe(375_000);
      expect(latestDeal.terminatedAt).toBeInstanceOf(Date);
    });

    it('agent terminateDeal while still shopping saves the live deal fee', async () => {
      const referralDoc = makeReferralDoc();
      referralDoc.clientType = 'Buyer';
      mockedReferralFindById.mockReturnValue(referralDoc);
      const latestDeal: any = makeLatestDealDoc();
      latestDeal.expectedAmountCents = 287_500;
      mockPaymentFindOneChain(latestDeal);

      const response: any = await postHandler(
        makeRequest({
          status: 'Active Lead',
          source: 'referral_table',
          terminateDeal: true,
          terminatedReason: 'appraisal',
        }),
        { params: { id: 'ref-1' } }
      );

      expect(response.status).toBe(200);
      expect(latestDeal.expectedAmountCents).toBe(0);
      expect(latestDeal.terminatedExpectedAmountCents).toBe(287_500);
    });

    it('keeps the original snapshot when an already-terminated deal is terminated again', async () => {
      asAdmin();
      const referralDoc = makeReferralDoc();
      referralDoc.clientType = 'Buyer';
      mockedReferralFindById.mockReturnValue(referralDoc);
      const originalTerminatedAt = new Date('2026-10-01T15:00:00.000Z');
      const latestDeal: any = makeLatestDealDoc();
      latestDeal.status = 'terminated';
      latestDeal.terminatedReason = 'inspection';
      latestDeal.terminatedAt = originalTerminatedAt;
      latestDeal.terminatedExpectedAmountCents = 375_000;
      mockPaymentFindOneChain(latestDeal);

      const response: any = await postHandler(
        makeRequest({ status: 'Terminated', source: 'referral_detail', terminatedReason: 'financing' }),
        { params: { id: 'ref-1' } }
      );

      expect(response.status).toBe(200);
      expect(latestDeal.terminatedReason).toBe('financing');
      expect(latestDeal.terminatedAt).toBe(originalTerminatedAt);
      expect(latestDeal.terminatedExpectedAmountCents).toBe(375_000);
    });

    it('clears the snapshot when a terminated deal is reactivated', async () => {
      asAdmin();
      const referralDoc = makeReferralDoc();
      referralDoc.clientType = 'Buyer';
      mockedReferralFindById.mockReturnValue(referralDoc);
      const latestDeal: any = makeLatestDealDoc();
      latestDeal.status = 'terminated';
      latestDeal.terminatedAt = new Date('2026-10-01T15:00:00.000Z');
      latestDeal.terminatedExpectedAmountCents = 375_000;
      mockPaymentFindOneChain(latestDeal);

      const response: any = await postHandler(makeRequest({ status: 'Closed', source: 'referral_detail' }), {
        params: { id: 'ref-1' },
      });

      expect(response.status).toBe(200);
      expect(latestDeal.status).toBe('closed');
      expect(latestDeal.terminatedAt).toBeNull();
      expect(latestDeal.terminatedExpectedAmountCents).toBeNull();
    });
  });
});
