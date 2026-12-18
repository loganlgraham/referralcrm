import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { logReferralActivity } from '@/lib/server/activities';
import { resolveAuditActorId } from '@/lib/server/audit';
import { reconcileClosingAdminTasks } from '@/lib/server/closing-task-reconciler';
import { Agent } from '@/models/agent';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

let postHandler: typeof import('@/app/api/payments/route').POST;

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

jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));

jest.mock('mongoose', () => ({
  Types: {
    ObjectId: {
      isValid: jest.fn(() => true),
    },
  },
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
    create: jest.fn(),
    updateMany: jest.fn(),
  },
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    findOne: jest.fn(),
  },
}));

jest.mock('@/models/lender', () => ({
  LenderMC: {
    find: jest.fn(),
  },
}));

jest.mock('@/models/user', () => ({
  User: {
    find: jest.fn(),
  },
}));

jest.mock('@/lib/email', () => ({
  isTransactionalEmailConfigured: jest.fn(() => false),
  sendTransactionalEmail: jest.fn(),
}));

jest.mock('@/lib/server/activities', () => ({
  logReferralActivity: jest.fn(),
}));

jest.mock('@/lib/server/admin-task-reconciler', () => ({
  reconcileReferralStatusTasks: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/server/closing-task-reconciler', () => ({
  reconcileClosingAdminTasks: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/server/audit', () => ({
  resolveAuditActorId: jest.fn(),
}));

jest.mock('@/lib/server/notifications', () => ({
  createAdminNotifications: jest.fn(),
}));

jest.mock('@/lib/referral-links', () => ({
  buildReferralLink: jest.fn(),
  getReferralAppBaseUrl: jest.fn(),
}));

const mockedGetCurrentSession = getCurrentSession as jest.MockedFunction<typeof getCurrentSession>;
const mockedConnectMongo = connectMongo as jest.MockedFunction<typeof connectMongo>;
const mockedReferralFindById = Referral.findById as jest.Mock;
const mockedPaymentCreate = Payment.create as jest.Mock;
const mockedPaymentUpdateMany = Payment.updateMany as jest.Mock;
const mockedAgentFindOne = Agent.findOne as jest.Mock;
const mockedLogReferralActivity = logReferralActivity as jest.MockedFunction<typeof logReferralActivity>;
const mockedResolveAuditActorId = resolveAuditActorId as jest.MockedFunction<typeof resolveAuditActorId>;
const mockedReconcileClosingAdminTasks = jest.mocked(reconcileClosingAdminTasks);

const makeRequest = (body: Record<string, unknown>) =>
  ({
    json: async () => body,
  } as any);

const makeReferralDoc = (overrides: Partial<Record<string, unknown>> = {}) => ({
  _id: { toString: () => 'ref123' },
  origin: 'admin',
  dealSide: 'buy',
  assignedAgent: null,
  status: 'Under Contract',
  statusLastUpdated: null,
  referralFeeDueCents: 50000,
  estPurchasePriceCents: 40000000,
  audit: [],
  propertyAddress: '',
  propertyCity: '',
  propertyState: '',
  save: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('Payments POST outside-agent handling', () => {
  beforeAll(async () => {
    ({ POST: postHandler } = await import('@/app/api/payments/route'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockedConnectMongo.mockResolvedValue(undefined as any);
    mockedGetCurrentSession.mockResolvedValue({
      user: { id: 'user-1', role: 'admin', name: 'Admin User' },
    } as any);
    mockedResolveAuditActorId.mockReturnValue('audit-actor-1' as any);
    mockedAgentFindOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'agent-db-1' }),
      }),
    });
    mockedPaymentCreate.mockResolvedValue({
      _id: { toString: () => 'pay-1' },
      createdAt: new Date('2026-03-03T12:00:00.000Z'),
      expectedAmountCents: 0,
      receivedAmountCents: 0,
      status: 'under_contract',
    });
    mockedPaymentUpdateMany.mockResolvedValue({ acknowledged: true });
  });

  it('forces zero owed values and marks referral Lost for outside-agent create', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 250000,
        receivedAmountCents: 120000,
        netReferralFeePaidCents: 10000,
        usedAssignedAgent: false,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedAmountCents: 0,
        receivedAmountCents: 0,
        netReferralFeePaidCents: 0,
        usedAssignedAgent: false,
        agentAttribution: 'OUTSIDE_AGENT',
      })
    );
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
    expect(referralDoc.status).toBe('Lost');
    expect(referralDoc).toMatchObject({ buyStatus: 'Lost', buyLostReason: null });
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref123');
    expect(referralDoc.save).toHaveBeenCalled();
    expect(mockedLogReferralActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        referralId: 'ref123',
        channel: 'status',
      })
    );
  });

  it.each([
    ['Buyer', 'sell'],
    ['Seller', 'buy'],
  ])('rejects a %s referral’s wrong-side %s contract before creating a payment', async (clientType, side) => {
    const doc = makeReferralDoc({ clientType, dealSide: side });
    mockedReferralFindById.mockResolvedValue(doc);
    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011', status: 'under_contract', side, expectedAmountCents: 190000,
    }));
    expect(response.status).toBe(422);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
    expect(doc.save).not.toHaveBeenCalled();
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('allows the agent assigned to both sides to add a sale without changing the buyer stage', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({ user: { id: 'agent-user-1', role: 'agent' } } as any);
    mockedReferralFindById.mockResolvedValue(makeReferralDoc({
      clientType: 'Both', buySideAgent: 'agent-db-1', sellSideAgent: 'agent-db-1',
    }));
    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011', status: 'under_contract', side: 'sell', expectedAmountCents: 190000,
    }));
    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(expect.objectContaining({ side: 'sell' }));
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('queues a purchase contract when a completed sale masks the purchase status', async () => {
    const referralDoc = makeReferralDoc({
      clientType: 'Both', status: 'Closed', sellStatus: 'Closed', buyStatus: 'Active Lead', dealSide: 'sell',
    });
    mockedReferralFindById.mockResolvedValue(referralDoc);
    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011', status: 'under_contract', side: 'buy',
      expectedAmountCents: 190000, usedAssignedAgent: true,
    }));
    expect(response.status).toBe(201);
    expect(referralDoc).toMatchObject({ status: 'Closed', buyStatus: 'Under Contract', buyLostReason: null });
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref123');
  });

  it('stores the entered contract duration when adding a completed deal directly', async () => {
    const doc = makeReferralDoc({ status: 'New Lead' });
    mockedReferralFindById.mockResolvedValue(doc);
    const dates = { underContractDate: '2026-02-09T07:00:00.000Z', closingDate: '2026-03-10T06:00:00.000Z' };
    mockedPaymentCreate.mockResolvedValueOnce({
      _id: 'pay-1', createdAt: new Date('2026-12-17T22:00:00Z'), status: 'paid', ...dates,
    });
    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011', status: 'paid', side: 'buy', ...dates,
      expectedAmountCents: 190000, receivedAmountCents: 190000, usedAssignedAgent: true, usedAfc: true,
    }));
    expect(response.status).toBe(201);
    expect(doc).toMatchObject({ sla: { daysToClose: 29, contractToCloseMinutes: 29 * 1440 } });
  });

  it('keeps normal fee behavior when assigned agent is used', async () => {
    const referralDoc = makeReferralDoc({
      status: 'Under Contract',
    });
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 190000,
        receivedAmountCents: 25000,
        usedAssignedAgent: true,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedAmountCents: 190000,
        receivedAmountCents: 25000,
        usedAssignedAgent: true,
      })
    );
    expect(referralDoc.status).toBe('Under Contract');
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
    expect(mockedLogReferralActivity).toHaveBeenCalledWith({
      referralId: 'ref123',
      actorRole: 'admin',
      actorId: 'user-1',
      channel: 'update',
      content: 'Deal created (Under Contract, buy-side)',
    });
  });

  it.each([
    ['closed', 'buy', true, true, true],
    ['closed', 'buy', true, false, false],
    ['closed', 'sell', true, true, null],
    ['closed', 'buy', false, true, null],
    ['closed', 'buy', true, undefined, null],
    ['under_contract', 'buy', true, true, null],
  ])('records final financing only on confirmed purchases (%s, %s, confirmed %s, AFC %s)', async (
    status, side, usedAfcConfirmedAtClosing, usedAfc, expected,
  ) => {
    mockedReferralFindById.mockResolvedValue(makeReferralDoc());
    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011',
      status,
      side,
      usedAfc,
      usedAfcConfirmedAtClosing,
      expectedAmountCents: 190000,
      closingDate: '2026-04-15T06:00:00.000Z',
    }));
    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(expect.objectContaining({ usedAfcAtClosing: expected }));
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith(
      expect.objectContaining({ newlyClosed: status === 'closed' })
    );
  });

  it('reconciles closing tasks after saving a new deal and its referral', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockResolvedValue(referralDoc);
    const closingDate = '2026-04-15T06:00:00.000Z';

    const response = await postHandler(makeRequest({
      referralId: '507f1f77bcf86cd799439011',
      status: 'under_contract',
      expectedAmountCents: 190000,
      closingDate,
    }));

    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(expect.objectContaining({ closingDate }));
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith({
      referralId: 'ref123',
      paymentId: 'pay-1',
      newlyClosed: false,
      actorId: 'user-1',
    });
    expect(mockedReconcileClosingAdminTasks.mock.invocationCallOrder[0]).toBeGreaterThan(
      referralDoc.save.mock.invocationCallOrder[0]
    );
  });

  it('normalizes a manually entered ZIP+4 when creating a deal', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 190000,
        receivedAmountCents: 0,
        usedAssignedAgent: true,
        usedAfc: true,
        propertyAddress: '50 Memorial Dr',
        propertyCity: 'Cambridge',
        propertyState: 'MA',
        propertyPostalCode: '02142-1314',
      })
    );

    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        propertyPostalCode: '02142',
        propertyPostalCodeSource: 'manual',
      })
    );
  });

  it('rejects terminated status without terminatedReason', async () => {
    const referralDoc = makeReferralDoc();
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'terminated',
        expectedAmountCents: 0,
        usedAssignedAgent: true,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(422);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
  });

  it('defaults deal side to the creator assigned side for agent users', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'agent-user-1', role: 'agent', name: 'Agent User' },
    } as any);
    const referralDoc = makeReferralDoc({
      assignedAgent: 'buy-agent-id',
      buySideAgent: 'buy-agent-id',
      sellSideAgent: 'agent-db-1',
      dealSide: 'buy',
    });
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 190000,
        usedAssignedAgent: true,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(201);
    expect(mockedPaymentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        side: 'sell',
        agentId: 'agent-db-1',
      })
    );
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('blocks agent from creating a deal on the opposite side', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'agent-user-1', role: 'agent', name: 'Agent User' },
    } as any);
    const referralDoc = makeReferralDoc({
      clientType: 'Both',
      assignedAgent: 'buy-agent-id',
      buySideAgent: 'agent-db-1',
      sellSideAgent: 'sell-agent-id',
      dealSide: 'buy',
    });
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 190000,
        side: 'sell',
        usedAssignedAgent: true,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(403);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
  });

  it('rejects an agent creating a deal on a referral they are not assigned to', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'agent-user-2', role: 'agent', name: 'Other Agent' },
    } as any);
    mockedAgentFindOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'other-agent' }),
      }),
    });
    const referralDoc = makeReferralDoc({
      assignedAgent: 'buy-agent-id',
      buySideAgent: 'buy-agent-id',
      sellSideAgent: 'sell-agent-id',
    });
    mockedReferralFindById.mockResolvedValue(referralDoc);

    const response = await postHandler(
      makeRequest({
        referralId: '507f1f77bcf86cd799439011',
        status: 'under_contract',
        expectedAmountCents: 190000,
        usedAssignedAgent: true,
        usedAfc: true,
      })
    );

    expect(response.status).toBe(403);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
  });
});
