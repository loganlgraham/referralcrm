import { PATCH as patchHandler, DELETE as deleteHandler } from '@/app/api/payments/route';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { Agent } from '@/models/agent';
import { isTransactionalEmailConfigured, sendTransactionalEmail } from '@/lib/email';
import { createAdminNotifications } from '@/lib/server/notifications';
import { logReferralActivity } from '@/lib/server/activities';
import { reconcileClosingAdminTasks } from '@/lib/server/closing-task-reconciler';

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
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    updateMany: jest.fn(),
  },
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    findOne: jest.fn(),
    findById: jest.fn(),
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
}));

const mockedGetCurrentSession = getCurrentSession as jest.MockedFunction<typeof getCurrentSession>;
const mockedConnectMongo = connectMongo as jest.MockedFunction<typeof connectMongo>;
const mockedPaymentFindById = Payment.findById as jest.Mock;
const mockedPaymentFindByIdAndUpdate = Payment.findByIdAndUpdate as jest.Mock;
const mockedPaymentUpdateMany = Payment.updateMany as jest.Mock;
const mockedReferralFindById = Referral.findById as jest.Mock;
const mockedAgentFindOne = Agent.findOne as jest.Mock;
const mockedAgentFindById = Agent.findById as jest.Mock;
const mockedIsTransactionalEmailConfigured = isTransactionalEmailConfigured as jest.MockedFunction<
  typeof isTransactionalEmailConfigured
>;
const mockedSendTransactionalEmail = sendTransactionalEmail as jest.MockedFunction<typeof sendTransactionalEmail>;
const mockedCreateAdminNotifications = createAdminNotifications as jest.MockedFunction<
  typeof createAdminNotifications
>;
const mockedLogReferralActivity = logReferralActivity as jest.MockedFunction<typeof logReferralActivity>;
const mockedReconcileClosingAdminTasks = jest.mocked(reconcileClosingAdminTasks);
let referralDoc: any;

const makeRequest = (body: Record<string, unknown>) =>
  ({
    json: async () => body,
  } as any);

describe('Payments PATCH outside-agent normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedConnectMongo.mockResolvedValue(undefined as any);
    mockedGetCurrentSession.mockResolvedValue({
      user: { id: 'admin-1', role: 'admin', name: 'Admin User' },
    } as any);
    mockedPaymentFindById.mockResolvedValue({
      _id: { toString: () => 'pay-1' },
      referralId: 'ref-1',
      status: 'under_contract',
      expectedAmountCents: 50000,
      receivedAmountCents: 10000,
      commissionBasisPoints: 300,
      referralFeeBasisPoints: 25,
      usedAssignedAgent: true,
      agentAttribution: 'AHA',
      side: 'buy',
      usedAfc: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:00:00.000Z'),
      closingDate: null,
    });
    referralDoc = {
      _id: { toString: () => 'ref-1' },
      populate: jest.fn().mockReturnThis(),
      save: jest.fn().mockResolvedValue(undefined),
      markModified: jest.fn(),
      origin: 'admin',
      status: 'Under Contract',
      borrower: {
        name: 'Referral One',
        firstName: 'Referral',
        email: 'borrower@example.com',
      },
      assignedAgent: {
        _id: { toString: () => 'agent-1' },
        name: 'Assigned Agent',
        email: 'agent@example.com',
      },
      sla: {},
      audit: [],
      autoUpdateRemindersEnabled: false,
    };
    mockedReferralFindById.mockReturnValue(referralDoc);
    mockedAgentFindById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ name: 'Assigned Agent Full' }),
      }),
    });
    mockedIsTransactionalEmailConfigured.mockReturnValue(false);
    mockedSendTransactionalEmail.mockResolvedValue(undefined as any);
    mockedPaymentFindByIdAndUpdate.mockResolvedValue({
      _id: { toString: () => 'pay-1' },
      status: 'under_contract',
      usedAssignedAgent: false,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: null,
    });
  });

  it('refreshes contract duration when correcting a historical date on an already paid deal', async () => {
    const underContractDate = '2026-02-11T07:00:00.000Z';
    const payment = {
      _id: 'pay-1', referralId: 'ref-1', status: 'paid', side: 'buy', usedAssignedAgent: true,
      closingDate: new Date('2026-04-07T06:00:00Z'), createdAt: new Date('2026-12-17T23:00:00Z'),
    };
    referralDoc.status = 'Closed';
    referralDoc.sla = { lastUnderContractAt: payment.createdAt, contractToCloseMinutes: 0, daysToClose: 0 };
    mockedPaymentFindById.mockResolvedValueOnce(payment);
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({ ...payment, underContractDate: new Date(underContractDate) });
    const response = await patchHandler(makeRequest({ id: 'pay-1', underContractDate }));
    expect(response.status).toBe(200);
    expect(referralDoc.sla).toMatchObject({ daysToClose: 55, contractToCloseMinutes: 55 * 1440 });
    expect(referralDoc.status).toBe('Closed');
  });

  it('reconciles closing tasks for a date-only edit without changing referral status', async () => {
    const closingDate = '2026-04-15T06:00:00.000Z';
    const response = await patchHandler(makeRequest({ id: 'pay-1', closingDate }));

    expect(response.status).toBe(200);
    expect(referralDoc.status).toBe('Under Contract');
    expect(mockedPaymentFindByIdAndUpdate).toHaveBeenCalledWith(
      'pay-1',
      expect.objectContaining({ closingDate }),
      { new: true }
    );
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith({
      referralId: 'ref-1',
      paymentId: 'pay-1',
      newlyClosed: false,
      actorId: 'admin-1',
    });
    expect(mockedReconcileClosingAdminTasks.mock.invocationCallOrder[0]).toBeGreaterThan(
      referralDoc.save.mock.invocationCallOrder[0]
    );
  });

  it('keeps a saved deal update successful when closing task reconciliation fails', async () => {
    const failure = new Error('Task storage unavailable');
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedReconcileClosingAdminTasks.mockRejectedValueOnce(failure);
    try {
      const response = await patchHandler(makeRequest({
        id: 'pay-1',
        closingDate: '2026-04-15T06:00:00.000Z',
      }));

      expect(response.status).toBe(200);
      expect(referralDoc.save).toHaveBeenCalled();
      expect(errorLog).toHaveBeenCalledWith(
        '[Admin Tasks] Failed to reconcile closing tasks after deal update:',
        failure
      );
    } finally {
      errorLog.mockRestore();
    }
  });

  it('reconciles closing tasks after deleting a deal', async () => {
    const deleteOne = jest.fn().mockResolvedValue(undefined);
    mockedPaymentFindById.mockResolvedValueOnce({ referralId: 'ref-1', deleteOne });
    mockedReferralFindById.mockReturnValueOnce({
      select: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(referralDoc),
    });

    const response = await deleteHandler(makeRequest({ id: 'pay-1' }));

    expect(response.status).toBe(200);
    expect(deleteOne).toHaveBeenCalled();
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith({
      referralId: 'ref-1',
      actorId: 'admin-1',
    });
    expect(mockedReconcileClosingAdminTasks.mock.invocationCallOrder[0]).toBeGreaterThan(
      deleteOne.mock.invocationCallOrder[0]
    );
  });

  it('nulls fee basis points and zeroes amounts when usedAssignedAgent becomes false', async () => {
    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        usedAssignedAgent: false,
        commissionBasisPoints: 300,
        referralFeeBasisPoints: 25,
        expectedAmountCents: 50000,
        receivedAmountCents: 10000,
      })
    );

    expect(response.status).toBe(200);
    expect(mockedPaymentFindByIdAndUpdate).toHaveBeenCalledWith(
      'pay-1',
      expect.objectContaining({
        usedAssignedAgent: false,
        commissionBasisPoints: null,
        referralFeeBasisPoints: null,
        expectedAmountCents: 0,
        receivedAmountCents: 0,
      }),
      { new: true }
    );
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
    expect(referralDoc).toMatchObject({ buyStatus: 'Lost', buyLostReason: null });
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
  });

  it.each([
    ['seller', 'buy', undefined],
    ['seller', 'sell', 'buy'],
    ['buyer', 'sell', 'buy'],
  ])('blocks the %s agent from editing a %s deal with requested side %s', async (id, original, side) => {
    mockedGetCurrentSession.mockResolvedValueOnce({ user: { id, role: 'agent' } } as any);
    Object.assign(referralDoc, {
      clientType: 'Both', buySideAgent: { userId: 'buyer' }, sellSideAgent: { userId: 'seller' },
    });
    mockedPaymentFindById.mockResolvedValueOnce({ referralId: 'ref-1', status: 'under_contract', side: original });
    const response = await patchHandler(makeRequest({ id: 'pay-1', status: 'closed', side }));
    expect(response.status).toBe(403);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
    expect(referralDoc.save).not.toHaveBeenCalled();
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it.each(['buy', 'sell'])('allows a dual-assigned agent to close the %s deal', async side => {
    mockedGetCurrentSession.mockResolvedValueOnce({ user: { id: 'shared', role: 'agent' } } as any);
    Object.assign(referralDoc, {
      clientType: 'Both', buySideAgent: { userId: 'shared' }, sellSideAgent: { userId: 'shared' },
      buyStatus: 'Under Contract', sellStatus: 'Under Contract',
    });
    mockedPaymentFindById.mockResolvedValueOnce({
      referralId: 'ref-1', status: 'under_contract', side, usedAssignedAgent: true,
    });
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: 'pay-1', status: 'closed', side, usedAssignedAgent: true,
    });
    const response = await patchHandler(makeRequest({ id: 'pay-1', status: 'closed', side }));
    expect(response.status).toBe(200);
    expect(referralDoc[side + 'Status']).toBe('Closed');
    expect(queueFubBuyerStage).toHaveBeenCalledTimes(side === 'buy' ? 1 : 0);
  });

  it('skips sale closings and keeps the buyer loss reason', async () => {
    Object.assign(referralDoc, {
      clientType: 'Both', buyStatus: 'Lost', buyLostReason: 'never_connected', sellStatus: 'Under Contract',
    });
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: 'pay-1', status: 'closed', side: 'sell', usedAssignedAgent: true,
    });
    const response = await patchHandler(makeRequest({ id: 'pay-1', status: 'closed', side: 'sell' }));
    expect(response.status).toBe(200);
    expect(referralDoc).toMatchObject({ buyStatus: 'Lost', buyLostReason: 'never_connected', sellStatus: 'Closed' });
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('skips purchase deal edits that leave the buyer under contract', async () => {
    Object.assign(referralDoc, { clientType: 'Buyer', buyStatus: 'Under Contract' });
    const response = await patchHandler(makeRequest({ id: 'pay-1', status: 'past_inspection' }));
    expect(response.status).toBe(200);
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  });

  it('does not notify admins for admin-driven deal status changes', async () => {
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'closed',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: new Date('2026-03-05T10:01:00.000Z'),
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'closed',
      })
    );

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).not.toHaveBeenCalled();
    expect(mockedReconcileClosingAdminTasks).toHaveBeenCalledWith(
      expect.objectContaining({ newlyClosed: true, paymentId: 'pay-1' })
    );
  });

  it('rejects invalid property ZIP values on deal edits', async () => {
    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        propertyPostalCode: '1234',
      })
    );

    expect(response.status).toBe(422);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('notifies admins when an admin moves a deal to under contract', async () => {
    mockedPaymentFindById.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      referralId: 'ref-1',
      status: 'past_inspection',
      expectedAmountCents: 50000,
      receivedAmountCents: 10000,
      commissionBasisPoints: 300,
      referralFeeBasisPoints: 25,
      usedAssignedAgent: true,
      agentAttribution: 'AHA',
      side: 'buy',
      usedAfc: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:00:00.000Z'),
      closingDate: null,
    });
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'under_contract',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: null,
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'under_contract',
      })
    );

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'status_change',
        content: expect.stringContaining('Under Contract'),
      })
    );
  });

  it('notifies admins for agent-driven deal status changes', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'agent-1', role: 'agent', name: 'Agent User' },
    } as any);
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'closed',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: new Date('2026-03-05T10:01:00.000Z'),
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'closed',
      })
    );

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalled();
  });

  it('rejects an agent updating a deal on someone else’s referral', async () => {
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'user-2', role: 'agent', name: 'Other Agent' },
    } as any);
    referralDoc.assignedAgent = {
      _id: { toString: () => 'agent-9' },
      name: 'Assigned Agent',
      email: 'agent@example.com',
    };
    referralDoc.buySideAgent = null;
    referralDoc.sellSideAgent = null;
    mockedAgentFindOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'agent-2' }),
      }),
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'closed',
      })
    );

    expect(response.status).toBe(403);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
    expect(mockedPaymentUpdateMany).not.toHaveBeenCalled();
  });

  it('notifies admins for MC-driven deal status changes', async () => {
    referralDoc.lender = { _id: { toString: () => 'lender-1' }, userId: 'mc-1' };
    mockedGetCurrentSession.mockResolvedValueOnce({
      user: { id: 'mc-1', role: 'mc', name: 'MC User' },
    } as any);
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'closed',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: new Date('2026-03-05T10:01:00.000Z'),
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'closed',
      })
    );

    expect(response.status).toBe(200);
    expect(mockedCreateAdminNotifications).toHaveBeenCalled();
  });

  it.each([
    { usedAfc: true, legacy: {} },
    { usedAfc: true, legacy: { sendClosedEmails: true, sendAgentNpsEmail: true } },
    { usedAfc: false, legacy: { sendClosedEmails: true } },
  ])('saves the close without sending emails for %j', async ({ usedAfc, legacy }) => {
    referralDoc.lender = {
      _id: { toString: () => 'lender-1' },
      name: 'MC One',
      email: 'mc@example.com',
    };
    mockedIsTransactionalEmailConfigured.mockReturnValue(true);
    const closingDate = '2026-03-05T07:00:00.000Z';
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'closed',
      usedAssignedAgent: true,
      usedAfc,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:01:00.000Z'),
      closingDate: new Date(closingDate),
    });

    const response = await patchHandler(makeRequest({
      id: 'pay-1',
      status: 'closed',
      ...legacy,
      closingDate,
      usedAfc,
      usedAfcConfirmedAtClosing: true,
    }));

    expect(response.status).toBe(200);
    expect(mockedPaymentFindByIdAndUpdate).toHaveBeenCalledWith(
      'pay-1',
      expect.objectContaining({ closingDate, usedAfc, usedAfcAtClosing: usedAfc }),
      { new: true }
    );
    expect(mockedSendTransactionalEmail).not.toHaveBeenCalled();
    expect(mockedLogReferralActivity).not.toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'email' })
    );
  });

  it('rejects terminated status updates without terminatedReason', async () => {
    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
      })
    );

    expect(response.status).toBe(422);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects newly terminated deals without nextReferralStatus', async () => {
    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
        terminatedReason: 'inspection',
      })
    );

    expect(response.status).toBe(422);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects Lost nextReferralStatus without lostReason', async () => {
    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
        terminatedReason: 'changed_mind',
        nextReferralStatus: 'Lost',
      })
    );

    expect(response.status).toBe(422);
    expect(mockedPaymentFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('parks the referral as Active Lead when a deal is terminated and the client is still shopping', async () => {
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'terminated',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:02:00.000Z'),
      closingDate: null,
    });
    referralDoc.clientType = 'Buyer';

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
        terminatedReason: 'financing',
        nextReferralStatus: 'Active Lead',
        expectedAmountCents: 0,
      })
    );

    expect(response.status).toBe(200);
    expect(referralDoc.buyStatus).toBe('Active Lead');
    expect(referralDoc.status).toBe('Active Lead');
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
    expect(mockedPaymentFindByIdAndUpdate).toHaveBeenCalledWith(
      'pay-1',
      expect.not.objectContaining({
        nextReferralStatus: expect.anything(),
        lostReason: expect.anything(),
      }),
      { new: true }
    );
  });

  it('parks the referral In Communication when a deal is terminated with maybe still shopping', async () => {
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'terminated',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:02:00.000Z'),
      closingDate: null,
    });
    referralDoc.clientType = 'Buyer';

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
        terminatedReason: 'appraisal',
        nextReferralStatus: 'In Communication',
        expectedAmountCents: 0,
      })
    );

    expect(response.status).toBe(200);
    expect(referralDoc.buyStatus).toBe('In Communication');
    expect(referralDoc.status).toBe('In Communication');
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
  });

  it('marks the referral Lost and stores the lost reason when shopping is no', async () => {
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'terminated',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:02:00.000Z'),
      closingDate: null,
    });
    referralDoc.clientType = 'Buyer';
    referralDoc.autoUpdateRemindersEnabled = true;
    referralDoc.estPurchasePriceCents = 50000000;
    referralDoc.referralFeeDueCents = 375000;

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'terminated',
        terminatedReason: 'changed_mind',
        nextReferralStatus: 'Lost',
        lostReason: 'no_longer_buying',
        expectedAmountCents: 0,
      })
    );

    expect(response.status).toBe(200);
    expect(referralDoc.buyStatus).toBe('Lost');
    expect(referralDoc.status).toBe('Lost');
    expect(referralDoc.lostReason).toBe('no_longer_buying');
    expect(referralDoc.buyLostReason).toBe('no_longer_buying');
    expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
    expect(referralDoc.estPurchasePriceCents).toBe(0);
    expect(referralDoc.referralFeeDueCents).toBe(0);
    expect(referralDoc.autoUpdateRemindersEnabled).toBe(false);
  });

  it('reactivates a terminated referral back to Active Lead when deal leaves terminated', async () => {
    mockedPaymentFindById.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      referralId: 'ref-1',
      status: 'terminated',
      expectedAmountCents: 50000,
      receivedAmountCents: 0,
      commissionBasisPoints: 300,
      referralFeeBasisPoints: 25,
      usedAssignedAgent: true,
      agentAttribution: 'AHA',
      side: 'buy',
      usedAfc: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:00:00.000Z'),
      closingDate: null,
    });
    referralDoc.status = 'Terminated';
    mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({
      _id: { toString: () => 'pay-1' },
      status: 'under_contract',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:02:00.000Z'),
      closingDate: null,
    });

    const response = await patchHandler(
      makeRequest({
        id: 'pay-1',
        status: 'under_contract',
      })
    );

    expect(response.status).toBe(200);
    expect(referralDoc.status).toBe('Active Lead');
    expect(referralDoc.audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'status',
          previousValue: 'Terminated',
          newValue: 'Active Lead',
        }),
      ])
    );
  });

  describe('lost referral fee snapshot on termination', () => {
    const terminatedPaymentResult = {
      _id: { toString: () => 'pay-1' },
      status: 'terminated',
      usedAssignedAgent: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:02:00.000Z'),
      closingDate: null,
    };

    const makeExistingPayment = (overrides: Record<string, unknown> = {}) => ({
      _id: { toString: () => 'pay-1' },
      referralId: 'ref-1',
      status: 'under_contract',
      expectedAmountCents: 50000,
      receivedAmountCents: 0,
      commissionBasisPoints: 300,
      referralFeeBasisPoints: 25,
      usedAssignedAgent: true,
      agentAttribution: 'AHA',
      side: 'buy',
      usedAfc: true,
      createdAt: new Date('2026-03-05T10:00:00.000Z'),
      updatedAt: new Date('2026-03-05T10:00:00.000Z'),
      closingDate: null,
      ...overrides,
    });

    const lastUpdatePayload = () =>
      mockedPaymentFindByIdAndUpdate.mock.calls[mockedPaymentFindByIdAndUpdate.mock.calls.length - 1][1] as Record<
        string,
        unknown
      >;

    beforeEach(() => {
      referralDoc.clientType = 'Buyer';
      mockedPaymentFindByIdAndUpdate.mockResolvedValue(terminatedPaymentResult);
    });

    it('admin termination saves the fee due even though the deal card sends expectedAmountCents: 0', async () => {
      const response = await patchHandler(
        makeRequest({
          id: 'pay-1',
          status: 'terminated',
          terminatedReason: 'financing',
          nextReferralStatus: 'Active Lead',
          expectedAmountCents: 0,
          receivedAmountCents: 0,
        })
      );

      expect(response.status).toBe(200);
      const payload = lastUpdatePayload();
      expect(payload.expectedAmountCents).toBe(0);
      expect(payload.terminatedExpectedAmountCents).toBe(50000);
      expect(payload.terminatedAt).toBeInstanceOf(Date);
      expect(referralDoc.referralFeeDueCents).toBe(0);
    });

    it('agent termination saves the fee due', async () => {
      mockedGetCurrentSession.mockResolvedValueOnce({
        user: { id: 'agent-1', role: 'agent', name: 'Agent User' },
      } as any);
      mockedPaymentFindById.mockResolvedValueOnce(makeExistingPayment({ expectedAmountCents: 412500 }));

      const response = await patchHandler(
        makeRequest({
          id: 'pay-1',
          status: 'terminated',
          terminatedReason: 'inspection',
          nextReferralStatus: 'In Communication',
        })
      );

      expect(response.status).toBe(200);
      const payload = lastUpdatePayload();
      expect(payload.expectedAmountCents).toBe(0);
      expect(payload.terminatedExpectedAmountCents).toBe(412500);
    });

    it('saves a legitimate $0 fee for an outside-agent deal', async () => {
      mockedPaymentFindById.mockResolvedValueOnce(
        makeExistingPayment({ usedAssignedAgent: false, agentAttribution: 'OUTSIDE_AGENT', expectedAmountCents: 0 })
      );

      const response = await patchHandler(
        makeRequest({
          id: 'pay-1',
          status: 'terminated',
          terminatedReason: 'appraisal',
          nextReferralStatus: 'Active Lead',
        })
      );

      expect(response.status).toBe(200);
      expect(lastUpdatePayload().terminatedExpectedAmountCents).toBe(0);
    });

    it('preserves the saved fee when a termination is retried or its reason is edited', async () => {
      mockedPaymentFindById.mockResolvedValueOnce(
        makeExistingPayment({
          status: 'terminated',
          expectedAmountCents: 0,
          terminatedReason: 'inspection',
          terminatedAt: new Date('2026-10-01T15:00:00.000Z'),
          terminatedExpectedAmountCents: 50000,
        })
      );

      const response = await patchHandler(
        makeRequest({
          id: 'pay-1',
          status: 'terminated',
          terminatedReason: 'financing',
          expectedAmountCents: 0,
        })
      );

      expect(response.status).toBe(200);
      const payload = lastUpdatePayload();
      expect(payload.terminatedReason).toBe('financing');
      expect(payload).not.toHaveProperty('terminatedAt');
      expect(payload).not.toHaveProperty('terminatedExpectedAmountCents');
    });

    it('clears the snapshot on reactivation and captures the new fee when terminated again', async () => {
      mockedPaymentFindById.mockResolvedValueOnce(
        makeExistingPayment({
          status: 'terminated',
          expectedAmountCents: 0,
          terminatedAt: new Date('2026-10-01T15:00:00.000Z'),
          terminatedExpectedAmountCents: 50000,
        })
      );
      mockedPaymentFindByIdAndUpdate.mockResolvedValueOnce({ ...terminatedPaymentResult, status: 'under_contract' });

      const reactivated = await patchHandler(
        makeRequest({ id: 'pay-1', status: 'under_contract', expectedAmountCents: 61000 })
      );

      expect(reactivated.status).toBe(200);
      expect(lastUpdatePayload()).toMatchObject({
        expectedAmountCents: 61000,
        terminatedAt: null,
        terminatedExpectedAmountCents: null,
      });

      mockedPaymentFindById.mockResolvedValueOnce(
        makeExistingPayment({ expectedAmountCents: 61000, terminatedAt: null, terminatedExpectedAmountCents: null })
      );

      const terminatedAgain = await patchHandler(
        makeRequest({
          id: 'pay-1',
          status: 'terminated',
          terminatedReason: 'changed_mind',
          nextReferralStatus: 'Active Lead',
          expectedAmountCents: 0,
        })
      );

      expect(terminatedAgain.status).toBe(200);
      expect(lastUpdatePayload().terminatedExpectedAmountCents).toBe(61000);
    });
  });
});
