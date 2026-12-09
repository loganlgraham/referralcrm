import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { GET } from '@/app/api/dashboard/route';

/** Mongoose-style query: every builder method chains, and awaiting it resolves to `value`. */
const chainableQuery = (value: unknown) => {
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'sort', 'lean', 'populate', 'limit', 'skip', 'exec']) {
    query[method] = () => query;
  }
  query.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
    Promise.resolve(value).then(onFulfilled, onRejected);
  return query;
};

let referralsFixture: unknown[] = [];
let paymentsFixture: unknown[] = [];
let agentsFixture: unknown[] = [];
let terminatedPaymentsFixture: unknown[] = [];

const isTerminatedPipeline = (pipeline: unknown) =>
  Array.isArray(pipeline) &&
  pipeline.some(
    (stage) =>
      typeof stage === 'object' &&
      stage !== null &&
      (stage as { $match?: { status?: unknown } }).$match?.status === 'terminated'
  );

jest.mock('@/lib/mongoose', () => ({
  connectMongo: jest.fn(() => Promise.resolve())
}));

jest.mock('@/lib/auth', () => ({
  getCurrentSession: jest.fn(() =>
    Promise.resolve({ user: { id: 'admin-1', role: 'admin', name: 'Admin', email: 'admin@example.com' } })
  )
}));

jest.mock('@/models/referral', () => ({
  Referral: {
    find: jest.fn(() => chainableQuery(referralsFixture)),
    aggregate: jest.fn(() => chainableQuery([]))
  }
}));

jest.mock('@/models/payment', () => ({
  Payment: {
    find: jest.fn(() => chainableQuery([])),
    distinct: jest.fn(() => chainableQuery([])),
    aggregate: jest.fn((pipeline: unknown) =>
      chainableQuery(isTerminatedPipeline(pipeline) ? terminatedPaymentsFixture : paymentsFixture)
    )
  }
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    find: jest.fn(() => chainableQuery(agentsFixture)),
    findOne: jest.fn(() => chainableQuery(null))
  }
}));

jest.mock('@/models/lender', () => ({
  LenderMC: {
    find: jest.fn(() => chainableQuery([])),
    findOne: jest.fn(() => chainableQuery(null))
  }
}));

jest.mock('@/models/pre-approval-metric', () => ({
  PreApprovalMetric: { find: jest.fn(() => chainableQuery([])) }
}));

jest.mock('@/models/activity', () => ({
  Activity: { aggregate: jest.fn(() => chainableQuery([])) }
}));

jest.mock('@/models/admin-task', () => ({
  ...(jest.requireActual('@/models/admin-task') as Record<string, unknown>),
  AdminTask: { find: jest.fn(() => chainableQuery([])) }
}));

afterEach(() => {
  jest.useRealTimers();
  referralsFixture = [];
  paymentsFixture = [];
  agentsFixture = [];
  terminatedPaymentsFixture = [];
});

describe('dashboard at UTC month rollover', () => {
  it('keeps November totals and closing-month cards until Mountain midnight', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T00:10:00.000Z'));
    const referral = {
      _id: new Types.ObjectId(),
      createdAt: new Date('2026-11-20T18:00:00.000Z'),
      updatedAt: new Date('2026-11-30T20:00:00.000Z'),
      borrower: { name: 'Rollover Test' },
      status: 'Closed',
      clientType: 'Buyer',
      origin: 'admin',
    };
    referralsFixture = [referral];
    paymentsFixture = [
      {
        _id: new Types.ObjectId(), referral, status: 'paid', side: 'buy',
        usedAssignedAgent: true, usedAfc: true,
        expectedAmountCents: 250000, receivedAmountCents: 250000,
        closingDate: new Date('2026-11-30T20:00:00.000Z'),
        paidDate: new Date('2026-12-01T00:05:00.000Z'),
        updatedAt: new Date('2026-12-01T00:05:00.000Z'),
      },
      {
        _id: new Types.ObjectId(), referral, status: 'under_contract', side: 'buy',
        usedAssignedAgent: true, usedAfc: true,
        expectedAmountCents: 100000, receivedAmountCents: 0,
        closingDate: new Date('2026-12-15T20:00:00.000Z'),
        updatedAt: new Date('2026-11-30T20:00:00.000Z'),
      }
    ];
    const response = await GET(new NextRequest('http://localhost/api/dashboard?timeframe=month'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.timeframe.start).toBe('2026-11-01T06:00:00.000Z');
    expect(body.timeframe.end).toBe('2026-12-01T06:59:59.999Z');
    expect(body.main.summary).toMatchObject({
      totalReferrals: 1,
      dealsClosedInTimeframe: 1,
      pendingClosingsThisMonth: 1,
      pendingClosingsNextMonth: 1,
    });
    expect(body.main.summary.realizedRevenueCents).toBe(250000);
  });
});

describe('report metric populations', () => {
  const reportDate = new Date('2026-12-08T18:00:00.000Z');
  const oldDate = new Date('2026-09-01T18:00:00.000Z');
  const makeReferral = (overrides: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(), createdAt: oldDate, updatedAt: reportDate,
    borrower: { name: 'Report Test' }, status: 'Active Lead', clientType: 'Buyer',
    origin: 'admin', propertyState: 'CO', preApprovalAmountCents: 20_000_000,
    ...overrides
  });
  const request = () => GET(new NextRequest('http://localhost/api/dashboard?timeframe=month'));

  it('uses current non-overlapping shopping and contract populations regardless of date range', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const shopping = makeReferral();
    // A stale referral status must not count an open contract again as a shopping referral.
    const contracted = makeReferral();
    referralsFixture = [shopping, contracted];
    agentsFixture = [];
    paymentsFixture = [{
      _id: new Types.ObjectId(), referral: contracted, status: 'under_contract', side: 'buy',
      usedAssignedAgent: true, usedAfc: true, expectedAmountCents: 100_000,
      receivedAmountCents: 0, contractPriceCents: 35_000_000,
      closingDate: new Date('2026-12-15T18:00:00.000Z'), updatedAt: oldDate,
      invoiceDate: oldDate
    }];
    const body = await (await request()).json();
    expect(body.main.summary.totalReferrals).toBe(0);
    expect(body.main.summary.currentPipeline).toEqual({
      shoppingReferrals: 1, underContractDeals: 1, valueCents: 55_000_000
    });
  });

  it('separates missing attach choices and reports no sample for an empty channel', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const agentId = new Types.ObjectId();
    const referral = makeReferral({ assignedAgent: agentId, status: 'Closed' });
    referralsFixture = [referral];
    agentsFixture = [{ _id: agentId, name: 'AHA OOS Test', ahaDesignation: 'AHA_OOS' }];
    paymentsFixture = [true, false, null].map((usedAfc) => ({
      _id: new Types.ObjectId(), referral, agentId, status: 'closed', side: 'buy',
      usedAssignedAgent: usedAfc, usedAfc, expectedAmountCents: 0, receivedAmountCents: 0,
      closingDate: reportDate, updatedAt: reportDate
    }));
    const body = await (await request()).json();
    expect(body.main.summary.attachRates.afc).toEqual({
      eligibleDeals: 3, attachedDeals: 1, outsideDeals: 1, missingInformationDeals: 1, rate: 50
    });
    expect(body.main.summary.attachRates.ahaOos).toEqual(body.main.summary.attachRates.afc);
    expect(body.main.summary.attachRates.aha.rate).toBeNull();
    expect(body.main.summary.afcDealsLost).toBe(1);
    expect(body.main.summary.afcDealsLostList).toHaveLength(1);
    expect(body.main.summary.ahaOosDealsLostList).toHaveLength(1);
  });

  it('makes state revenue reconcile to received revenue and its trend', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const referral = makeReferral({ status: 'Closed' });
    referralsFixture = [referral];
    agentsFixture = [];
    const payment = {
      _id: new Types.ObjectId(), referral, status: 'paid', side: 'buy',
      usedAssignedAgent: true, usedAfc: true, expectedAmountCents: 150_000,
      receivedAmountCents: 150_000, closingDate: oldDate, invoiceDate: oldDate,
      updatedAt: reportDate
    };
    paymentsFixture = [
      payment,
      // A positive receipt on a deal not marked received cannot inflate only the state breakdown.
      { ...payment, _id: new Types.ObjectId(), status: 'closed', invoiceDate: reportDate, receivedAmountCents: 80_000 },
      { ...payment, _id: new Types.ObjectId(), paidDate: oldDate, receivedAmountCents: 90_000 }
    ];
    const body = await (await request()).json();
    expect(body.main.summary.realizedRevenueCents).toBe(150_000);
    expect(body.main.revenueByState).toEqual([{ label: 'CO', value: 150_000 }]);
    expect(body.main.trends.revenue.reduce((sum: number, row: { value: number }) => sum + row.value, 0)).toBe(150_000);
  });

  it('keeps report deals and attach rates in the referral channel when the closing agent differs', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const agentId = new Types.ObjectId();
    const referral = makeReferral({
      assignedAgent: agentId, status: 'Closed',
      inboundEmail: { channel: 'AHA_OOS', routeHint: 'AHA_OOS', messageId: 'network-report-test' }
    });
    referralsFixture = [referral];
    agentsFixture = [{ _id: agentId, name: 'AHA Agent', ahaDesignation: 'AHA' }];
    paymentsFixture = [{
      _id: new Types.ObjectId(), referral, agentId, status: 'paid', side: 'buy',
      usedAssignedAgent: true, usedAfc: true, expectedAmountCents: 150_000,
      receivedAmountCents: 100_000, paidDate: reportDate, closingDate: reportDate,
      updatedAt: reportDate
    }];
    terminatedPaymentsFixture = [{
      _id: new Types.ObjectId(), referral, agentId, status: 'terminated', side: 'buy',
      usedAssignedAgent: true, usedAfc: true, expectedAmountCents: 0,
      receivedAmountCents: 0, terminatedAt: reportDate, terminatedExpectedAmountCents: 75_000,
      invoiceDate: oldDate, updatedAt: reportDate
    }];
    const baseUrl = 'http://localhost/api/dashboard?timeframe=month&network=AHA_OOS';
    const dashboard = await (await GET(new NextRequest(baseUrl))).json();
    expect(dashboard.main.summary.dealsClosedInTimeframe).toBe(0);
    expect(dashboard.main.terminatedDeals.totalDeals).toBe(0);
    const report = await (await GET(new NextRequest(`${baseUrl}&networkBasis=referral`))).json();
    expect(report.main.summary.dealsClosedInTimeframe).toBe(1);
    expect(report.main.terminatedDeals.totalDeals).toBe(1);
    expect(report.main.terminatedDeals.estimatedDateDeals).toBe(0);
    expect(report.main.summary.attachRates.ahaOos.rate).toBe(100);
    expect(report.main.summary.attachRates.aha.rate).toBeNull();
    expect(report.main.summary.reportRevenue).toEqual({
      generatedCents: 150_000, receivedCents: 100_000, outstandingCents: 50_000
    });
  });
});
