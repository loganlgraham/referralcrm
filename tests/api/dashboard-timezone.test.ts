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
      chainableQuery(isTerminatedPipeline(pipeline) ? [] : paymentsFixture)
    )
  }
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    find: jest.fn(() => chainableQuery([])),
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

afterEach(() => jest.useRealTimers());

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
