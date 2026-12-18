import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { GET } from '@/app/api/dashboard/route';
import { getCurrentSession } from '@/lib/auth';
import { Agent } from '@/models/agent';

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

  it('matches the lost referral KPI by loss date and network, including missing and inferred reasons', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const assignedAgent = new Types.ObjectId();
    const otherAgent = new Types.ObjectId();
    agentsFixture = [
      { _id: assignedAgent, name: 'AHA Test', ahaDesignation: 'AHA' },
      { _id: otherAgent, name: 'OOS Test', ahaDesignation: 'AHA_OOS' }
    ];
    const lost = { status: 'Lost', assignedAgent, statusLastUpdated: reportDate };
    const latest = makeReferral({
      ...lost, borrower: { name: '  Avery Jones  ' }, lostReason: 'never_connected'
    });
    referralsFixture = [
      makeReferral({ ...lost, statusLastUpdated: new Date('2026-12-01T07:00:00Z'), lostReason: 'other' }),
      makeReferral({ ...lost, statusLastUpdated: null, updatedAt: new Date('2026-12-02T07:00:00Z') }),
      makeReferral({
        ...lost, statusLastUpdated: new Date('2026-12-04T07:00:00Z'),
        lostReason: 'never_connected', lostReasonSource: 'inferred'
      }),
      latest,
      makeReferral({ ...lost, statusLastUpdated: new Date('2026-12-01T06:59:59Z') }),
      makeReferral({ ...lost, assignedAgent: otherAgent }),
      makeReferral({ ...lost, status: 'Active Lead', lostReason: 'other' }),
      makeReferral({ ...lost, status: 'Terminated' })
    ];

    const response = await GET(new NextRequest('http://localhost/api/dashboard?timeframe=month&network=AHA'));
    const { main, agent } = await response.json();
    expect(main.summary.totalReferrals).toBe(0);
    expect(main.summary.lostReferrals).toBe(4);
    expect(agent.lostAttribution.totalCount).toBe(4);
    expect(main.lostReferrals.breakdown).toEqual([
      { label: 'Never able to reach the borrower', value: 2, percentage: 50 },
      { label: 'Other', value: 1, percentage: 25 },
      { label: 'Reason not recorded', value: 1, percentage: 25 }
    ]);
    expect(main.lostReferrals.referrals).toMatchObject([
      { referralId: latest._id.toString(), borrowerName: 'Avery Jones', lostAt: reportDate.toISOString(),
        reasonLabel: 'Never able to reach the borrower', reasonInferred: false, dateEstimated: false },
      { reasonLabel: 'Never able to reach the borrower', reasonInferred: true },
      { reasonLabel: 'Reason not recorded', dateEstimated: true },
      { reasonLabel: 'Other', dateEstimated: false }
    ]);
  });

  it('keeps the new loss details on the admin dashboard only', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const agent = { _id: new Types.ObjectId(), name: 'AHA Test', ahaDesignation: 'AHA' };
    agentsFixture = [agent];
    referralsFixture = [
      makeReferral({ status: 'Lost', assignedAgent: agent._id, statusLastUpdated: reportDate, lostReason: 'other' })
    ];
    jest.mocked(getCurrentSession).mockResolvedValueOnce({
      user: { id: 'agent-1', role: 'agent', name: agent.name, email: 'agent@example.com' },
      expires: '2027-01-01T00:00:00Z'
    });
    jest.mocked(Agent.findOne).mockReturnValueOnce(chainableQuery(agent) as never);
    const { main } = await (await request()).json();
    expect(main.summary.lostReferrals).toBe(1);
    expect(main.lostReferrals).toEqual({ breakdown: [], referrals: [] });
  });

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

  it('uses a completed deal’s calendar dates over stale zero-day timing and ignores projected closings', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const referral = makeReferral({
      status: 'Closed', createdAt: reportDate, referralDate: new Date('2026-01-08T18:00:00Z'), sla: { daysToClose: 0 },
    });
    referralsFixture = [referral];
    const payment = {
      referral, side: 'buy', usedAssignedAgent: true, usedAfc: true,
      expectedAmountCents: 150_000, receivedAmountCents: 0, updatedAt: reportDate,
    };
    paymentsFixture = [
      { ...payment, _id: new Types.ObjectId(), status: 'under_contract',
        underContractDate: new Date('2026-01-12T07:00:00Z'), closingDate: new Date('2026-02-01T07:00:00Z') },
      { ...payment, _id: new Types.ObjectId(), status: 'paid',
        underContractDate: new Date('2026-02-11T07:00:00Z'), closingDate: new Date('2026-04-07T06:00:00Z') },
    ];
    const { admin } = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=ytd'))).json();
    expect(admin.totalReferrals).toBe(1);
    expect(admin.averageDaysContractToClose).toBe(55);
    expect(admin.slaAverages.daysToClose).toBe(55);
    expect((await (await request()).json()).admin.totalReferrals).toBe(0);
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

  it('uses agent classification for report deals and attach rates even when the intake mailbox differs', async () => {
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
    const legacyReport = await (await GET(new NextRequest(`${baseUrl}&networkBasis=referral`))).json();
    expect(legacyReport.main.summary.dealsClosedInTimeframe).toBe(0);
    const report = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=month&network=AHA'))).json();
    expect(report.main.summary.dealsClosedInTimeframe).toBe(1);
    expect(report.main.terminatedDeals.totalDeals).toBe(1);
    expect(report.main.terminatedDeals.estimatedDateDeals).toBe(0);
    expect(report.main.summary.attachRates.aha.rate).toBe(100);
    expect(report.main.summary.attachRates.ahaOos.rate).toBeNull();
    expect(report.main.summary.reportRevenue).toEqual({
      generatedCents: 150_000, receivedCents: 100_000, outstandingCents: 50_000
    });
  });

  it('counts closing volume in the close month while crediting conversion to the received month', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const referralAgentId = new Types.ObjectId();
    const historicalDealAgentId = new Types.ObjectId();
    const lenderId = new Types.ObjectId();
    agentsFixture = [
      { _id: referralAgentId, name: 'Assigned OOS', ahaDesignation: 'AHA_OOS' },
      { _id: historicalDealAgentId, name: 'Closing OOS', ahaDesignation: 'AHA_OOS' }
    ];
    const previousYear = makeReferral({ lender: lenderId, assignedAgent: referralAgentId, createdAt: new Date('2026-01-10T18:00:00Z'), referralDate: new Date('2025-12-05T18:00:00Z') });
    const january = makeReferral({ lender: lenderId, assignedAgent: referralAgentId, createdAt: new Date('2026-01-20T18:00:00Z') });
    referralsFixture = [previousYear, january];
    paymentsFixture = [previousYear, january].map((referral) => ({
      _id: new Types.ObjectId(), referral, agentId: historicalDealAgentId, status: 'paid', side: 'buy',
      usedAssignedAgent: true, usedAfc: true, expectedAmountCents: 100_000, receivedAmountCents: 100_000,
      closingDate: new Date('2026-03-10T06:00:00Z'), paidDate: new Date('2026-04-05T06:00:00Z'), updatedAt: reportDate
    }));
    const march = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=custom&start=2026-03-01&end=2026-03-31&network=AHA_OOS'))).json();
    expect(march.main.summary).toMatchObject({ dealsClosed: 2, dealsClosedInTimeframe: 2, totalReferrals: 0, cohortClosedDeals: 0, closeRate: 0 });
    expect(march.main.summary.dealsClosedList).toHaveLength(2);
    expect(march.main.trends.deals.reduce((sum: number, row: { value: number }) => sum + row.value, 0)).toBe(2);
    expect(Agent.find).toHaveBeenLastCalledWith({ _id: { $in: expect.arrayContaining([historicalDealAgentId]) } });
    const januaryReport = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=custom&start=2026-01-01&end=2026-01-31&network=AHA_OOS'))).json();
    expect(januaryReport.main.summary).toMatchObject({ dealsClosedInTimeframe: 0, totalReferrals: 1, cohortClosedDeals: 1, closeRate: 100 });
    expect(januaryReport.main.trends.closeRate).toEqual([{ key: '2026-01', label: 'Jan 26', value: 100 }]);
    const mc = januaryReport.mc.kpiLeaderboard.rankedMcs.find((entry: { id: string }) => entry.id === lenderId.toString());
    expect(mc.kpis.find((entry: { key: string }) => entry.key === 'afcCloseRate'))
      .toMatchObject({ rawValue: 100, displayValue: '100.0% (1/1)' });
    expect(januaryReport.main.monthlyReferrals.find((row: { monthKey: string }) => row.monthKey === '2026-01'))
      .toMatchObject({ totalReferrals: 1 });
  });

  it('keeps partial-month rate numerators inside the same received-date cohort as the denominator', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const beforeWindow = makeReferral({ createdAt: new Date('2026-01-10T18:00:00Z') });
    const inWindow = makeReferral({ createdAt: new Date('2026-01-20T18:00:00Z') });
    const stillShopping = makeReferral({ createdAt: new Date('2026-01-25T18:00:00Z') });
    referralsFixture = [beforeWindow, inWindow, stillShopping];
    paymentsFixture = [beforeWindow, inWindow].map((referral) => ({
      _id: new Types.ObjectId(), referral, status: 'closed', side: 'buy', usedAssignedAgent: true,
      expectedAmountCents: 100_000, receivedAmountCents: 0, closingDate: new Date('2026-03-10T06:00:00Z'), updatedAt: reportDate
    }));
    const body = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=custom&start=2026-01-15&end=2026-01-31'))).json();
    expect(body.main.summary).toMatchObject({ totalReferrals: 2, cohortClosedDeals: 1, closeRate: 50, dealsClosedInTimeframe: 0 });
    expect(body.main.trends.closeRate).toEqual([{ key: '2026-01', label: 'Jan 26', value: 50 }]);
  });

  it('attributes mixed purchase and sale closings to their own agents when payment agent IDs are absent', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const buyId = new Types.ObjectId();
    const sellId = new Types.ObjectId();
    agentsFixture = [{ _id: buyId, name: 'AHA Buyer Agent', ahaDesignation: 'AHA' }, { _id: sellId, name: 'OOS Seller Agent', ahaDesignation: 'AHA_OOS' }];
    const referral = makeReferral({ clientType: 'Both', assignedAgent: buyId, buySideAgent: buyId, sellSideAgent: sellId, inboundEmail: { channel: 'AGIT' } });
    referralsFixture = [referral];
    paymentsFixture = ['buy', 'sell'].map((side) => ({
      _id: new Types.ObjectId(), referral, status: 'closed', side, usedAssignedAgent: true, usedAfc: true,
      expectedAmountCents: 100_000, receivedAmountCents: 0, closingDate: reportDate, updatedAt: reportDate
    }));
    for (const network of ['AHA', 'AHA_OOS']) {
      const body = await (await GET(new NextRequest(`http://localhost/api/dashboard?timeframe=month&network=${network}`))).json();
      expect(body.main.summary.dealsClosedInTimeframe).toBe(1);
      expect(body.main.summary.dealsClosedList).toHaveLength(1);
      expect(body.main.summary.dealsClosedList[0].agentName).toBe(network === 'AHA' ? 'AHA Buyer Agent' : 'OOS Seller Agent');
    }
  });

  it('keeps main and agent composite close rates with their assigned-agent referral cohort', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const assignedId = new Types.ObjectId();
    const closingId = new Types.ObjectId();
    agentsFixture = [{ _id: assignedId, name: 'AHA Assigned', ahaDesignation: 'AHA' }, { _id: closingId, name: 'OOS Closing', ahaDesignation: 'AHA_OOS' }];
    const referral = makeReferral({ createdAt: new Date('2026-12-02T18:00:00Z'), assignedAgent: assignedId, inboundEmail: { channel: 'AHA_OOS' } });
    referralsFixture = [referral];
    paymentsFixture = [{
      _id: new Types.ObjectId(), referral, agentId: closingId, status: 'closed', side: 'buy', usedAssignedAgent: true,
      expectedAmountCents: 100_000, receivedAmountCents: 0, closingDate: reportDate, updatedAt: reportDate
    }];
    const body = await (await GET(new NextRequest('http://localhost/api/dashboard?timeframe=month&network=AHA'))).json();
    expect(body.main.summary).toMatchObject({ dealsClosedInTimeframe: 0, cohortClosedDeals: 1, totalReferrals: 1, closeRate: 100 });
    const agent = body.agent.ahaLeaderboards.rankedAgents.find((entry: { id: string }) => entry.id === assignedId.toString());
    expect(agent.kpis.find((entry: { key: string }) => entry.key === 'closeRate')).toMatchObject({ rawValue: 100 });
  });

  it('does not invent a closing date from payment or referral timestamps', async () => {
    jest.useFakeTimers().setSystemTime(reportDate);
    const referral = makeReferral({ createdAt: reportDate, sla: { lastClosedAt: reportDate } });
    referralsFixture = [referral];
    paymentsFixture = [{
      _id: new Types.ObjectId(), referral, status: 'paid', side: 'buy', usedAssignedAgent: true,
      expectedAmountCents: 100_000, receivedAmountCents: 100_000,
      paidDate: reportDate, invoiceDate: reportDate, updatedAt: reportDate
    }];
    const body = await (await request()).json();
    expect(body.main.summary).toMatchObject({ dealsClosedInTimeframe: 0, totalReferrals: 1, cohortClosedDeals: 1, closeRate: 100 });
  });
});
