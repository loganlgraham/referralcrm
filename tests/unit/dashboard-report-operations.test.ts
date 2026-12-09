import { Types } from 'mongoose';

import { buildOperationalReportSections, operationalClosingDay, outstandingReferralFeeCents } from '@/lib/server/dashboard-report-operations';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/models/agent', () => ({ Agent: { find: jest.fn() } }));
jest.mock('@/models/payment', () => ({ Payment: { find: jest.fn() } }));
jest.mock('@/models/referral', () => ({ Referral: { find: jest.fn() } }));

const query = (rows: unknown[]) => ({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(rows) }) });
const paymentFind = Payment.find as jest.Mock;
const referralFind = Referral.find as jest.Mock;
const agentFind = Agent.find as jest.Mock;

const referralId = new Types.ObjectId();
const agentId = new Types.ObjectId();
const now = new Date('2026-11-30T19:00:00Z');

const payment = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  referralId,
  agentId,
  status: 'closed',
  closingDate: new Date('2026-11-23T07:00:00Z'),
  expectedAmountCents: 250_000,
  receivedAmountCents: 0,
  referralFeeBasisPoints: 2500,
  usedAssignedAgent: true,
  propertyAddress: '123 Main Street',
  ...overrides
});

describe('operational dashboard report sections', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    paymentFind.mockReturnValue(query([]));
    referralFind.mockReturnValue(query([{ _id: referralId, borrower: { name: 'Jamie Buyer' }, assignedAgent: agentId, origin: 'admin' }]));
    agentFind.mockReturnValue(query([{ _id: agentId, name: 'Alex Agent', ahaDesignation: 'AHA_OOS' }]));
  });

  it('keeps UTC date-only imports on their written date and evaluates real instants in Mountain time', () => {
    expect(operationalClosingDay('2026-11-30T00:00:00.000Z')).toBe('2026-11-30');
    expect(operationalClosingDay('2026-11-30T05:30:00.000Z')).toBe('2026-11-29');
    expect(operationalClosingDay('invalid')).toBeNull();
  });

  it('preserves explicit zero fees and subtracts partial receipts without falling back to a default fee', () => {
    expect(outstandingReferralFeeCents({ expectedAmountCents: 0 })).toBe(0);
    expect(outstandingReferralFeeCents({ expectedAmountCents: 250_000, referralFeeBasisPoints: 0 })).toBe(0);
    expect(outstandingReferralFeeCents({ expectedAmountCents: 250_000, receivedAmountCents: 100_000 })).toBe(150_000);
    expect(outstandingReferralFeeCents({ expectedAmountCents: 250_000, receivedAmountCents: 300_000 })).toBe(0);
  });

  it('lists overdue closed/payment-sent/partial-paid deals with remaining balances and durable deal links', async () => {
    const partial = payment({ status: 'paid', receivedAmountCents: 100_000 });
    const sent = payment({ status: 'payment_sent' });
    paymentFind.mockReturnValue(query([
      partial,
      sent,
      payment({ status: 'paid', receivedAmountCents: 250_000 }),
      payment({ status: 'terminated' }),
      payment({ status: 'under_contract' }),
      payment({ closingDate: new Date('2026-11-30T00:00:00Z') }),
      payment({ referralFeeBasisPoints: 0 }),
      payment({ usedAssignedAgent: false }),
      payment({ agentAttribution: 'OUTSIDE_AGENT' }),
      payment({ closingDate: null })
    ]));

    const [section] = await buildOperationalReportSections({ metrics: ['overduePayments'], now });
    expect(section.rows).toHaveLength(3);
    expect(section.rows[0]).toEqual({ label: '2 deals with unpaid fees', value: '$4,000 outstanding' });
    expect(section.rows[1].value).toBe('$1,500 outstanding');
    expect(section.rows[1].description).toContain('7 days since closing');
    expect(section.rows[1].links).toEqual([
      { label: 'View deal', url: `https://referrio.app/referrals/${referralId}#deal-${partial._id}` },
      { label: 'View referral', url: `https://referrio.app/referrals/${referralId}` }
    ]);
    expect(section.rows[2].description).toContain('Payment Sent');
    expect(section.windowLabel).toContain('Closed at least 7 days ago · Any unpaid balance');
    expect(referralFind).toHaveBeenCalledWith(expect.objectContaining({ deletedAt: null }));
  });

  it('excludes no-fee AGIT, agent-created, and Glenn Beck referrals from overdue balances', async () => {
    const agitAgentId = new Types.ObjectId();
    const agentReferralId = new Types.ObjectId();
    const excludedReferralId = new Types.ObjectId();
    paymentFind.mockReturnValue(query([
      payment({ agentId: agitAgentId }),
      payment({ referralId: agentReferralId }),
      payment({ referralId: excludedReferralId })
    ]));
    referralFind.mockReturnValue(query([
      { _id: referralId, origin: 'admin' },
      { _id: agentReferralId, origin: 'agent' },
      { _id: excludedReferralId, origin: 'admin', endorser: ' Glenn Beck ' }
    ]));
    agentFind.mockReturnValue(query([
      { _id: agentId, name: 'Alex Agent', ahaDesignation: 'AHA' },
      { _id: agitAgentId, name: 'Taylor Agent', ahaDesignation: 'AGIT' }
    ]));
    const [section] = await buildOperationalReportSections({ metrics: ['overduePayments'], now });
    expect(section.rows).toEqual([]);
    expect(section.emptyMessage).toBe('No unpaid referral fees on deals closed at least 7 days ago.');
  });

  it('includes any positive balance after seven calendar days while excluding zero, fully paid, and recent deals', async () => {
    const oneCentRemaining = payment({ status: 'paid', expectedAmountCents: 15_000, receivedAmountCents: 14_999 });
    const onlySixDays = payment({ closingDate: '2026-11-24T00:00:00Z', expectedAmountCents: 5_000 });
    const belowOldMinimum = payment({ expectedAmountCents: 15_000, receivedAmountCents: 10_001 });
    const fullyPaid = payment({ status: 'paid', expectedAmountCents: 15_000, receivedAmountCents: 15_000 });
    const zeroFee = payment({ expectedAmountCents: 0 });
    paymentFind.mockReturnValue(query([oneCentRemaining, onlySixDays, belowOldMinimum, fullyPaid, zeroFee]));

    const [section] = await buildOperationalReportSections({ metrics: ['overduePayments'], now });
    expect(section.rows).toHaveLength(3);
    expect(section.rows[0]).toEqual({ label: '2 deals with unpaid fees', value: '$50 outstanding' });
    expect(section.rows[1].value).toBe('$0.01 outstanding');
    expect(section.rows[2].value).toBe('$49.99 outstanding');
    expect(section.rows[1].description).toContain('7 days since closing');
    expect(section.rows[1].links?.[0].url).toContain(`#deal-${oneCentRemaining._id}`);
  });

  it('counts the overdue age by Mountain calendar days across the spring DST change', async () => {
    // Seven calendar days have elapsed even though only 167 hours have passed.
    const afterSpringChange = new Date('2026-03-09T06:00:00Z');
    paymentFind.mockReturnValue(query([
      payment({ closingDate: '2026-03-02T07:00:00Z', expectedAmountCents: 5_000 }),
      payment({ closingDate: '2026-03-03T07:00:00Z', expectedAmountCents: 5_000 })
    ]));
    const [section] = await buildOperationalReportSections({ metrics: ['overduePayments'], now: afterSpringChange });
    expect(section.rows).toHaveLength(2);
    expect(section.rows[1].description).toContain('7 days since closing');
    expect(section.rows[1].description).toContain('Closed Mar 2, 2026');
  });

  it('shows only active upcoming deals in the seven-day calendar window with the actual agent designation', async () => {
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-11-30T00:00:00Z' }),
      payment({ status: 'clear_to_close', closingDate: '2026-12-06T07:00:00Z' }),
      payment({ status: 'under_contract', closingDate: '2026-12-07T00:00:00Z' }),
      payment({ status: 'under_contract', closingDate: '2026-11-29T07:00:00Z' }),
      payment({ status: 'closed', closingDate: '2026-12-01T07:00:00Z' }),
      payment({ status: 'paid', closingDate: '2026-12-01T07:00:00Z' }),
      payment({ status: 'terminated', closingDate: '2026-12-01T07:00:00Z' })
    ]));
    const [section] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], now });
    expect(section.rows).toHaveLength(3);
    expect(section.rows[0].value).toBe('2');
    expect(section.rows[1].value).toBe('Nov 30, 2026');
    expect(section.rows[2].value).toBe('Dec 6, 2026');
    expect(section.rows[1].description).toContain('Alex Agent (AHA OOS)');
    expect(section.windowLabel).toContain('Next 7 days, including today');
    expect(section.rows[1].links).toHaveLength(2);
  });

  it('filters by the payment agent and falls back to the referral agent when missing', async () => {
    const otherAgentId = new Types.ObjectId();
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-12-01T07:00:00Z', agentId: otherAgentId }),
      payment({ status: 'under_contract', closingDate: '2026-12-01T07:00:00Z', agentId: null })
    ]));
    agentFind.mockReturnValue(query([
      { _id: agentId, name: 'Alex Agent', ahaDesignation: 'AHA_OOS' },
      { _id: otherAgentId, name: 'Taylor Agent', ahaDesignation: 'AGIT' }
    ]));
    const [section] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], network: 'AHA_OOS', now });
    expect(section.rows[0].value).toBe('1');
    expect(section.rows[1].description).toContain('Alex Agent (AHA OOS)');
    expect(section.rows).toHaveLength(2);
  });

  it.each(['overduePayments', 'upcomingClosings'] as const)('uses agent designation ahead of the imported channel in %s', async (metric) => {
    const otherReferralId = new Types.ObjectId();
    const otherAgentId = new Types.ObjectId();
    const dealFields = metric === 'overduePayments'
      ? { status: 'closed', closingDate: '2026-11-23T07:00:00Z' }
      : { status: 'under_contract', closingDate: '2026-12-01T07:00:00Z' };
    paymentFind.mockReturnValue(query([
      payment({ ...dealFields, referralId, agentId }),
      payment({ ...dealFields, referralId: otherReferralId, agentId: otherAgentId })
    ]));
    referralFind.mockReturnValue(query([
      { _id: referralId, borrower: { name: 'AHA Client' }, assignedAgent: agentId, origin: 'admin', inboundEmail: { channel: 'AHA' } },
      { _id: otherReferralId, borrower: { name: 'OOS Client' }, assignedAgent: otherAgentId, origin: 'admin', inboundEmail: { channel: 'AHA_OOS' } }
    ]));
    agentFind.mockReturnValue(query([
      { _id: agentId, name: 'Alex Agent', ahaDesignation: 'AHA_OOS' },
      { _id: otherAgentId, name: 'Taylor Agent', ahaDesignation: 'AHA' }
    ]));

    const [section] = await buildOperationalReportSections({ metrics: [metric], network: 'AHA', now });
    expect(section.rows).toHaveLength(2);
    expect(section.rows[1].label).toContain('OOS Client');
    expect(section.rows[1].description).toContain('Taylor Agent (AHA)');
    expect(section.rows[0].value).toBe(metric === 'overduePayments' ? '$2,500 outstanding' : '1');
  });

  it('loads side agents when resolving a manual referral channel', async () => {
    referralFind.mockReturnValue(query([
      { _id: referralId, borrower: { name: 'Jamie Seller' }, sellSideAgent: agentId, origin: 'admin', clientType: 'Seller' }
    ]));
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-12-01T07:00:00Z', agentId: null })
    ]));

    const [section] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], network: 'AHA_OOS', now });
    expect(section.rows[0].value).toBe('1');
    expect(agentFind).toHaveBeenCalledWith({ _id: { $in: [agentId] } });
    expect(section.rows[1].description).toContain('Alex Agent (AHA OOS)');
  });

  it('keeps buy and sell deals with their own agent and channel on a Both referral', async () => {
    const sellAgentId = new Types.ObjectId();
    referralFind.mockReturnValue(query([
      { _id: referralId, borrower: { name: 'Keith Both' }, assignedAgent: sellAgentId, buySideAgent: agentId, sellSideAgent: sellAgentId, clientType: 'Both', inboundEmail: { channel: 'AHA' } }
    ]));
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-12-01T07:00:00Z', agentId: null, side: 'buy', propertyAddress: '100 Buy Street' }),
      payment({ status: 'under_contract', closingDate: '2026-12-02T07:00:00Z', agentId: null, side: 'sell', propertyAddress: '200 Sell Street' })
    ]));
    agentFind.mockReturnValue(query([
      { _id: agentId, name: 'Alex Agent', ahaDesignation: 'AHA_OOS' },
      { _id: sellAgentId, name: 'Sam Seller', ahaDesignation: 'AHA' }
    ]));

    const [oos] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], network: 'AHA_OOS', now });
    expect(oos.rows[0].value).toBe('1');
    expect(oos.rows[1].label).toContain('100 Buy Street');
    expect(oos.rows[1].description).toContain('Alex Agent (AHA OOS) · Buy-side');
    const [aha] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], network: 'AHA', now });
    expect(aha.rows[0].value).toBe('1');
    expect(aha.rows[1].label).toContain('200 Sell Street');
    expect(aha.rows[1].description).toContain('Sam Seller (AHA) · Sell-side');
  });

  it('labels older seller deals using the referral while preserving an explicit payment side', async () => {
    referralFind.mockReturnValue(query([
      { _id: referralId, borrower: { name: 'Jamie Seller' }, assignedAgent: agentId, origin: 'admin', clientType: 'Seller', dealSide: 'buy' }
    ]));
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-12-01T07:00:00Z', side: null }),
      payment({ status: 'under_contract', closingDate: '2026-12-02T07:00:00Z', side: 'buy' })
    ]));

    const [section] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], now });
    expect(section.rows[1].description).toContain('Sell-side');
    expect(section.rows[2].description).toContain('Buy-side');
  });

  it('uses Mountain-time today near a UTC date change and includes the DST transition day once', async () => {
    const beforeMidnightMt = new Date('2026-11-02T05:30:00Z');
    paymentFind.mockReturnValue(query([
      payment({ status: 'under_contract', closingDate: '2026-11-01T00:00:00Z' }),
      payment({ status: 'under_contract', closingDate: '2026-11-02T07:00:00Z' })
    ]));
    const [section] = await buildOperationalReportSections({ metrics: ['upcomingClosings'], upcomingClosingDays: 1, now: beforeMidnightMt });
    expect(section.rows[0].value).toBe('1');
    expect(section.rows[1].value).toBe('Nov 1, 2026');
    expect(section.windowLabel).toContain('Next 1 day, including today');
  });
});
