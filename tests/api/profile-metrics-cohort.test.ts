import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';

import { GET } from '@/app/api/profile/metrics/route';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

const agentId = new Types.ObjectId();
const otherAgentId = new Types.ObjectId();
let referralsFixture: unknown[] = [];
let paymentsFixture: unknown[] = [];
let lostAssignmentsFixture: unknown[] = [];

function query(value: unknown) {
  return { select: () => ({ lean: () => Promise.resolve(value) }) };
}

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn(() => Promise.resolve()) }));
jest.mock('@/lib/auth', () => ({
  getCurrentSession: jest.fn(() => Promise.resolve({ user: { id: 'profile-agent', role: 'agent' } }))
}));
jest.mock('@/models/referral', () => ({
  Referral: {
    find: jest.fn((filter: Record<string, unknown>) =>
      query(filter.lostAssignments ? lostAssignmentsFixture : filter.status === 'Lost' ? [] : referralsFixture)
    )
  }
}));
jest.mock('@/models/payment', () => ({
  Payment: { aggregate: jest.fn(() => Promise.resolve(paymentsFixture)) }
}));
jest.mock('@/models/agent', () => ({
  Agent: {
    findOne: jest.fn(() => ({
      select: () => Promise.resolve({ _id: agentId, toObject: () => ({ npsScore: 9 }) })
    }))
  }
}));

const makeReferral = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  assignedAgent: agentId,
  clientType: 'Buyer',
  deletedAt: null,
  createdAt: new Date('2026-01-15T18:00:00.000Z'),
  ...overrides
});

const makePayment = (referral: ReturnType<typeof makeReferral>, overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  referral,
  status: 'paid',
  side: 'buy',
  usedAssignedAgent: true,
  closingDate: new Date('2026-01-20T18:00:00.000Z'),
  paidDate: new Date('2026-02-05T18:00:00.000Z'),
  updatedAt: new Date('2026-02-05T18:00:00.000Z'),
  expectedAmountCents: 100_000,
  receivedAmountCents: 100_000,
  ...overrides
});

async function januaryMetrics() {
  const response = await GET(new NextRequest(
    'http://localhost/api/profile/metrics?timeframe=custom&start=2026-01-01&end=2026-01-31'
  ));
  expect(response.status).toBe(200);
  return (await response.json()).metrics;
}

beforeEach(() => {
  jest.clearAllMocks();
  referralsFixture = [];
  paymentsFixture = [];
  lostAssignmentsFixture = [];
});

afterEach(() => jest.useRealTimers());

describe('profile closing dates and referral cohorts', () => {
  it('counts January closings separately from January referrals that close later', async () => {
    const priorYearReferral = makeReferral({
      referralDate: new Date('2025-12-10T18:00:00.000Z')
    });
    const januaryImport = makeReferral({
      referralDate: new Date('2026-01-08T18:00:00.000Z'),
      createdAt: new Date('2026-02-02T18:00:00.000Z')
    });
    const stillShopping = makeReferral();
    referralsFixture = [priorYearReferral, januaryImport, stillShopping];
    paymentsFixture = [
      makePayment(priorYearReferral),
      makePayment(januaryImport, {
        closingDate: new Date('2026-03-15T18:00:00.000Z'),
        paidDate: new Date('2026-03-20T18:00:00.000Z')
      })
    ];

    expect(await januaryMetrics()).toMatchObject({
      totalReferrals: 2,
      dealsClosed: 1,
      closeRate: 50,
      revenueRealizedCents: 0,
      revenueExpectedCents: 0,
      activePipeline: 0
    });
    expect(Referral.find).toHaveBeenCalledWith(expect.objectContaining({
      deletedAt: null,
      $or: [{ assignedAgent: agentId }, { buySideAgent: agentId }, { sellSideAgent: agentId }]
    }));
    const firstQuery = (Referral.find as jest.Mock).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(firstQuery).not.toHaveProperty('createdAt');
  });

  it('honors deal and side ownership without adding reassigned winners to the cohort', async () => {
    const sharedReferral = makeReferral({
      clientType: 'Both', assignedAgent: otherAgentId,
      buySideAgent: otherAgentId, sellSideAgent: agentId
    });
    const reassignedReferral = makeReferral({ assignedAgent: otherAgentId, buySideAgent: otherAgentId });
    const deletedReferral = makeReferral({ deletedAt: new Date('2026-01-25T18:00:00.000Z') });
    referralsFixture = [sharedReferral, deletedReferral];
    paymentsFixture = [
      makePayment(sharedReferral, { side: 'buy' }),
      makePayment(sharedReferral, { side: 'sell' }),
      makePayment(sharedReferral, { side: 'sell', agentId: otherAgentId }),
      makePayment(reassignedReferral, { agentId }),
      makePayment(deletedReferral, { agentId }),
      makePayment(sharedReferral, { side: 'sell', usedAssignedAgent: false }),
      makePayment(sharedReferral, { side: 'sell', usedAssignedAgent: null }),
      makePayment(sharedReferral, { side: 'sell', agentAttribution: 'OUTSIDE_AGENT' })
    ];

    expect(await januaryMetrics()).toMatchObject({ totalReferrals: 1, dealsClosed: 2, closeRate: 100 });
    expect(Payment.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ $match: expect.objectContaining({ 'referral.deletedAt': null }) })
    ]));
  });

  it('does not substitute payment or editing dates when the closing date is missing', async () => {
    const referral = makeReferral();
    referralsFixture = [referral];
    paymentsFixture = [makePayment(referral, {
      closingDate: null,
      paidDate: new Date('2026-01-20T18:00:00.000Z'),
      invoiceDate: new Date('2026-01-19T18:00:00.000Z'),
      updatedAt: new Date('2026-01-21T18:00:00.000Z')
    })];

    expect(await januaryMetrics()).toMatchObject({
      totalReferrals: 1, dealsClosed: 0, closeRate: 100, revenueRealizedCents: 100_000
    });
  });

  it('uses Mountain month boundaries for both receipt cohorts and closing volume', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-02-01T00:10:00.000Z'));
    const lateJanuary = makeReferral({ createdAt: new Date('2026-02-01T06:30:00.000Z') });
    const february = makeReferral({ createdAt: new Date('2026-02-01T07:00:00.000Z') });
    referralsFixture = [lateJanuary, february];
    paymentsFixture = [
      makePayment(lateJanuary, { closingDate: '2026-01-31' }),
      makePayment(february, { closingDate: new Date('2026-02-01T07:00:00.000Z') })
    ];

    const response = await GET(new NextRequest('http://localhost/api/profile/metrics?timeframe=month'));
    expect((await response.json()).metrics).toMatchObject({
      totalReferrals: 1, dealsClosed: 1, closeRate: 100
    });
  });

  it('retains historical lost assignments for all time without adding an empty date filter', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-02-01T00:10:00.000Z'));
    lostAssignmentsFixture = [{ lostAssignments: [
      { agent: agentId, lostAt: new Date('2023-03-10T18:00:00.000Z') },
      { agent: agentId, lostAt: new Date('2026-01-20T18:00:00.000Z') },
      { agent: otherAgentId, lostAt: new Date('2025-04-20T18:00:00.000Z') },
      { agent: agentId, lostAt: new Date('2026-02-02T18:00:00.000Z') }
    ] }];

    const response = await GET(new NextRequest('http://localhost/api/profile/metrics?timeframe=all'));
    expect((await response.json()).metrics.lostReferrals).toBe(2);
    expect(Referral.find).toHaveBeenCalledWith(expect.objectContaining({
      lostAssignments: {
        $elemMatch: {
          agent: agentId,
          lostAt: { $lte: new Date('2026-02-01T06:59:59.999Z') }
        }
      }
    }));
  });

  it.each(['', '?timeframe=unknown'])('keeps the default current-month cohort for %s', async (queryString) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-02-01T00:10:00.000Z'));
    referralsFixture = [
      makeReferral(),
      makeReferral({ createdAt: new Date('2025-12-10T18:00:00.000Z') })
    ];

    const response = await GET(new NextRequest(`http://localhost/api/profile/metrics${queryString}`));
    const result = await response.json();
    expect(result.metrics.totalReferrals).toBe(1);
    expect(result.timeframeLabel).toBe('This Month');
  });
});
