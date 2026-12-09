import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import { buildDashboardReport } from '@/lib/server/dashboard-report';

const referralFindMock = jest.fn();
const referralAggregateMock = jest.fn();
const paymentFindMock = jest.fn();
const agentFindMock = jest.fn();
const lenderFindMock = jest.fn();
const operationalSectionsMock = jest.fn();

jest.mock('@/lib/server/dashboard-report-operations', () => ({
  buildOperationalReportSections: (...args: unknown[]) => operationalSectionsMock(...args)
}));

jest.mock('@/models/referral', () => ({
  Referral: {
    find: (...args: unknown[]) => referralFindMock(...args),
    aggregate: (...args: unknown[]) => referralAggregateMock(...args)
  }
}));

jest.mock('@/models/payment', () => ({
  Payment: {
    find: (...args: unknown[]) => paymentFindMock(...args)
  }
}));

jest.mock('@/models/agent', () => ({
  Agent: {
    find: (...args: unknown[]) => agentFindMock(...args)
  }
}));

jest.mock('@/models/lender', () => ({
  LenderMC: {
    find: (...args: unknown[]) => lenderFindMock(...args)
  }
}));

const buildLeanQuery = <T,>(value: T) => ({
  select: () => ({
    lean: () => Promise.resolve(value)
  }),
  lean: () => Promise.resolve(value)
});

const originalFetch = global.fetch;

describe('buildDashboardReport', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    referralFindMock.mockReturnValue(buildLeanQuery([]));
    referralAggregateMock.mockResolvedValue([]);
    paymentFindMock.mockReturnValue(buildLeanQuery([]));
    agentFindMock.mockReturnValue(buildLeanQuery([]));
    lenderFindMock.mockReturnValue(buildLeanQuery([]));
    operationalSectionsMock.mockResolvedValue([]);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const mockDashboardResponse = (overrides: Record<string, unknown> = {}) => {
    const payload = {
      main: {
        summary: {
          totalReferrals: 53,
          dealsClosed: 4,
          dealsClosedInTimeframe: 4,
          dealsUnderContract: 6,
          closeRate: 7.5,
          cohortClosedDeals: 4,
          activePipeline: 41,
          expectedRevenueCents: 4_620_800,
          realizedRevenueCents: 1_200_000,
          reportRevenue: { generatedCents: 2_000_000, receivedCents: 1_200_000, outstandingCents: 4_620_800 },
          afcAttachRate: 80,
          afcDealsLost: 1,
          ahaAttachRate: 50,
          ahaDealsLost: 2,
          ahaOosAttachRate: 33,
          ahaOosDealsLost: 1
        },
        funnel: {
          stages: [{ status: 'New Lead', count: 5, conversionFromPrevious: 100, dropOffPercent: 0, avgDaysInStage: null }],
          terminal: { lostTotal: 0, terminatedTotal: 0 }
        },
        revenueByState: [
          { label: 'CO', value: 800_000 },
          { label: 'GA', value: 200_000 },
          { label: 'Unknown', value: 0 }
        ],
        trends: { revenue: [{ key: 'w1', label: 'Apr 1', value: 1_200_000 }] },
        terminatedDeals: { breakdown: [{ label: 'Inspection', value: 3 }], totalLostReferralFeeCents: 90_000 }
      },
      ...overrides
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => payload,
      text: async () => ''
    }) as unknown as typeof fetch;
  };

  it('drops "Unknown" and zero-revenue rows from the geography section', async () => {
    mockDashboardResponse();

    const report = await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['geography'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const section = report.sections.find((s) => s.id === 'geography');
    expect(section).toBeDefined();
    expect(section?.rows.map((r) => r.label)).toEqual(['CO', 'GA']);
    expect(section?.rows[0].value).toBe('$8,000');
  });

  it('buckets referrals by network with Unpaired/AHA/AHA OOS/AGIT and preserves unclassified paired referrals', async () => {
    mockDashboardResponse();
    const agentAhaId = new Types.ObjectId();
    const agentOosId = new Types.ObjectId();
    const agentAgitId = new Types.ObjectId();
    const agentUndesignatedId = new Types.ObjectId();

    referralFindMock.mockReturnValueOnce(
      buildLeanQuery([
        // Unpaired (no lender)
        { _id: new Types.ObjectId(), lender: null, ahaBucket: null, org: 'AFC', assignedAgent: null },
        // Paired + AHA agent
        { _id: new Types.ObjectId(), lender: new Types.ObjectId(), ahaBucket: null, org: 'AHA', assignedAgent: agentAhaId },
        // Paired + AHA_OOS agent
        { _id: new Types.ObjectId(), lender: new Types.ObjectId(), ahaBucket: null, org: 'AHA', assignedAgent: agentOosId },
        // Paired + AGIT agent
        { _id: new Types.ObjectId(), lender: new Types.ObjectId(), ahaBucket: null, org: 'AFC', assignedAgent: agentAgitId },
        // Paired + agent with no channel signal remains visible
        { _id: new Types.ObjectId(), lender: new Types.ObjectId(), ahaBucket: null, org: 'AFC', assignedAgent: agentUndesignatedId },
        // Paired + ahaBucket signal even without agent
        { _id: new Types.ObjectId(), lender: new Types.ObjectId(), ahaBucket: 'AHA_OOS', org: 'AFC', assignedAgent: null }
      ])
    );

    agentFindMock.mockReturnValueOnce(
      buildLeanQuery([
        { _id: agentAhaId, ahaDesignation: 'AHA' },
        { _id: agentOosId, ahaDesignation: 'AHA_OOS' },
        { _id: agentAgitId, ahaDesignation: 'AGIT' },
        { _id: agentUndesignatedId, ahaDesignation: null }
      ])
    );


    const report = await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['network'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const section = report.sections.find((s) => s.id === 'network');
    expect(section).toBeDefined();
    const rows = Object.fromEntries((section?.rows ?? []).map((row) => [row.label, row.value]));
    expect(rows).toEqual({
      'Referrals received': '6',
      AHA: '1',
      'AHA OOS': '2',
      AGIT: '1',
      Unpaired: '1',
      Unclassified: '1'
    });
  });

  it('lists mortgage consultants with their transfer counts, crediting the original MC on reassignment', async () => {
    mockDashboardResponse();
    const lenderAId = new Types.ObjectId();
    const lenderBId = new Types.ObjectId();

    referralFindMock.mockReturnValueOnce(
      buildLeanQuery([
        // 6 transfers that stayed with Karim L
        { lender: lenderAId },
        { lender: lenderAId },
        { lender: lenderAId },
        { lender: lenderAId },
        { lender: lenderAId },
        { lender: lenderAId },
        // Reassigned from Karim L -> Umed Y, but still credited to Karim L
        {
          lender: lenderBId,
          audit: [
            {
              field: 'lender',
              previousValue: lenderAId.toString(),
              newValue: lenderBId.toString(),
              timestamp: '2026-02-01'
            }
          ]
        },
        // 3 transfers that stayed with Umed Y
        { lender: lenderBId },
        { lender: lenderBId },
        { lender: lenderBId }
      ])
    );

    lenderFindMock.mockReturnValueOnce(
      buildLeanQuery([
        { _id: lenderAId, name: 'Karim L' },
        { _id: lenderBId, name: 'Umed Y' }
      ])
    );


    const report = await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['preApprovals'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const section = report.sections.find((s) => s.id === 'preApprovals');
    expect(section?.rows).toEqual(expect.arrayContaining([
      { label: 'Total transfers', value: '10' },
      { label: 'Karim L', value: '7 transfers' },
      { label: 'Umed Y', value: '3 transfers' }
    ]));
  });

  it('keeps revenue summary focused on money without duplicating contract or conversion modules', async () => {
    mockDashboardResponse();
    const report = await buildDashboardReport({
      reportName: 'Test', reportTimeframe: 'This month', metrics: ['summary'],
      origin: 'http://localhost:3000', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].title).toBe('Revenue summary');
    expect(report.sections[0].rows.map(({ label, value }) => ({ label, value }))).toEqual([
      { label: 'Referral fees generated', value: '$20,000' },
      { label: 'Revenue received', value: '$12,000' },
      { label: 'Outstanding revenue (owed)', value: '$46,208' }
    ]);
    expect(paymentFindMock).not.toHaveBeenCalled();
  });

  it('excludes terminated payments from Under Contract counts via the query filter', async () => {
    mockDashboardResponse();


    await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['contracts'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    expect(paymentFindMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: { $ne: 'terminated' } })
    );
  });

  it('excludes sell-side payments from Under Contract counts', async () => {
    mockDashboardResponse();

    const referralBuyId = new Types.ObjectId();
    const referralSellId = new Types.ObjectId();
    const agentAhaId = new Types.ObjectId();

    paymentFindMock.mockReturnValueOnce(
      buildLeanQuery([
        { referralId: referralBuyId, usedAssignedAgent: true, agentId: agentAhaId, side: 'buy' },
        { referralId: referralSellId, usedAssignedAgent: true, agentId: agentAhaId, side: 'sell' }
      ])
    );

    referralFindMock.mockReturnValueOnce(
      buildLeanQuery([
        { _id: referralBuyId, assignedAgent: agentAhaId, dealSide: 'buy', clientType: 'Buyer' },
        { _id: referralSellId, assignedAgent: agentAhaId, dealSide: 'sell', clientType: 'Seller' }
      ])
    );

    agentFindMock.mockReturnValueOnce(buildLeanQuery([{ _id: agentAhaId, ahaDesignation: 'AHA' }]));


    const report = await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['contracts'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const summary = report.sections.find((s) => s.id === 'contracts');
    const rows = Object.fromEntries((summary?.rows ?? []).map((row) => [row.label, row.value]));
    expect(rows['Referrals entering contract']).toBe('1');
    expect(rows['AHA']).toBe('1');
  });

  it('surfaces an Unclassified sub-row when an attached agent has no designation', async () => {
    mockDashboardResponse();

    const referralId = new Types.ObjectId();
    const agentId = new Types.ObjectId();

    paymentFindMock.mockReturnValueOnce(
      buildLeanQuery([{ referralId, usedAssignedAgent: true, agentId }])
    );
    referralFindMock.mockReturnValueOnce(
      buildLeanQuery([{ _id: referralId, assignedAgent: agentId }])
    );
    agentFindMock.mockReturnValueOnce(buildLeanQuery([{ _id: agentId, ahaDesignation: null }]));


    const report = await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This month',
      metrics: ['contracts'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const summary = report.sections.find((s) => s.id === 'contracts');
    const rows = Object.fromEntries((summary?.rows ?? []).map((row) => [row.label, row.value]));
    expect(rows['AHA']).toBe('0');
    expect(rows['Unclassified']).toBe('1');
  });

  it('requests the dashboard with an explicit custom range for "This week"', async () => {
    mockDashboardResponse();


    await buildDashboardReport({
      reportName: 'Test',
      reportTimeframe: 'This week',
      metrics: ['summary'],
      origin: 'http://localhost:3000',
      auth: { kind: 'cookie', cookie: '' }
    });

    const fetchMock = global.fetch as unknown as jest.Mock;
    expect(fetchMock).toHaveBeenCalled();
    const requestedUrl = new URL(String(fetchMock.mock.calls[0][0]));
    // The dashboard's native `week` timeframe ends at endOfDay(now); the report
    // must instead pin the full Mon–Sun calendar week via custom start/end.
    expect(requestedUrl.searchParams.get('timeframe')).toBe('custom');
    expect(requestedUrl.searchParams.get('start')).toBeTruthy();
    expect(requestedUrl.searchParams.get('end')).toBeTruthy();
  });

  it('resolves separate quarter, YTD and previous-week windows and prints each across outputs', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T15:00:00.000Z'));
    try {
      mockDashboardResponse();
      const report = await buildDashboardReport({
        reportName: 'Weekly overview', reportTimeframe: 'This month',
        metrics: ['closeRate', 'revenue', 'contracts', 'preApprovals'],
        metricSettings: {
          closeRate: { timeframe: 'Last quarter' }, revenue: { timeframe: 'Year to date' },
          contracts: { timeframe: 'Last week' }, preApprovals: { timeframe: 'Last week' }
        },
        origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: 'session=test' }
      });
      expect(report.windowLabel).toBe('Custom section dates');
      expect(report.sections.map((section) => section.id)).toEqual(['closeRate', 'revenue', 'contracts', 'preApprovals']);
      expect(report.sections[0].windowLabel).toBe('Last quarter · Jul 1, 2026 – Sep 30, 2026');
      expect(report.sections[1].windowLabel).toBe('Year to date · Jan 1, 2026 – Nov 30, 2026');
      expect(report.sections[2].windowLabel).toBe('Last week · Nov 23, 2026 – Nov 29, 2026');
      const fetchMock = global.fetch as unknown as jest.Mock;
      const urls = fetchMock.mock.calls.map(([url]) => new URL(String(url)));
      expect(urls).toHaveLength(5);
      expect(urls.every((url) => url.searchParams.get('timeframe') === 'custom')).toBe(true);
      expect(urls.filter((url) => url.searchParams.get('network') === 'ALL').map((url) => url.searchParams.get('start'))).toEqual([
        '2026-07-01T06:00:00.000Z', '2026-01-01T07:00:00.000Z'
      ]);
      expect(paymentFindMock).toHaveBeenCalledWith(expect.objectContaining({
        underContractDate: { $gte: new Date('2026-11-23T07:00:00.000Z'), $lte: new Date('2026-11-30T06:59:59.999Z') }
      }));
      for (const output of [report.html, report.text, report.csv]) {
        expect(output).toContain('Jul 1, 2026');
        expect(output).toContain('Jan 1, 2026');
        expect(output).toContain('Nov 23, 2026');
      }
    } finally { jest.useRealTimers(); }
  });

  it('shares one dashboard request per channel for sections with the same effective dates', async () => {
    mockDashboardResponse();
    await buildDashboardReport({
      reportName: 'Same window', reportTimeframe: 'Year to date', metrics: ['closeRate', 'revenue', 'geography'],
      metricSettings: { closeRate: { timeframe: 'Year to date' } },
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(global.fetch).toHaveBeenCalledTimes(4);
    const fetchMock = global.fetch as unknown as jest.Mock;
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('network')).sort()).toEqual(['AGIT', 'AHA', 'AHA_OOS', 'ALL']);
  });

  it('groups transferred referrals by assigned agent designation ahead of intake channel', async () => {
    const lenderId = new Types.ObjectId();
    const agentId = new Types.ObjectId();
    const referrals = [
      { _id: new Types.ObjectId(), lender: lenderId, origin: 'admin', assignedAgent: agentId, inboundEmail: { channel: 'AHA_OOS' } },
      { _id: new Types.ObjectId(), lender: lenderId, origin: 'admin', assignedAgent: agentId, inboundEmail: { channel: 'AHA' } }
    ];
    referralFindMock.mockReturnValue(buildLeanQuery(referrals));
    agentFindMock.mockReturnValue(buildLeanQuery([{ _id: agentId, ahaDesignation: 'AGIT' }]));
    lenderFindMock.mockReturnValue(buildLeanQuery([{ _id: lenderId, name: 'Example MC' }]));
    const report = await buildDashboardReport({
      reportName: 'Transfers', reportTimeframe: 'Last week', metrics: ['preApprovals'], network: 'AGIT',
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
    expect(rows).toEqual({ 'Total transfers': '2', 'Example MC': '2 transfers' });
  });

  it('loads and credits the selected contract agent ahead of the referral agent and intake channel', async () => {
    const referralId = new Types.ObjectId();
    const agentId = new Types.ObjectId();
    const referralAgentId = new Types.ObjectId();
    paymentFindMock.mockReturnValue(buildLeanQuery([
      { referralId, agentId, usedAssignedAgent: true, side: 'buy' },
      { referralId, agentId, usedAssignedAgent: true, side: 'buy' }
    ]));
    referralFindMock.mockReturnValue(buildLeanQuery([
      { _id: referralId, assignedAgent: referralAgentId, origin: 'admin', inboundEmail: { channel: 'AHA_OOS' } }
    ]));
    agentFindMock.mockReturnValue(buildLeanQuery([
      { _id: agentId, ahaDesignation: 'AGIT' },
      { _id: referralAgentId, ahaDesignation: 'AHA' }
    ]));
    const report = await buildDashboardReport({
      reportName: 'Contracts', reportTimeframe: 'Last week', metrics: ['contracts'], network: 'AGIT',
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
    expect(rows['Referrals entering contract']).toBe('1');
    expect(rows['AHA OOS']).toBe('0');
    expect(rows.AHA).toBe('0');
    expect(rows.AGIT).toBe('1');
    expect(rows['Missing information']).toBe('1');
    expect(agentFindMock).toHaveBeenCalledWith({ _id: { $in: expect.arrayContaining([agentId, referralAgentId]) } });
  });

  it('uses the buy-side agent for a contract on a Both referral when the payment agent is missing', async () => {
    const referralId = new Types.ObjectId();
    const assignedAgentId = new Types.ObjectId();
    const buySideAgentId = new Types.ObjectId();
    paymentFindMock.mockReturnValue(buildLeanQuery([
      { referralId, side: 'buy', usedAssignedAgent: true, usedAfc: true },
      { referralId, side: 'sell', agentId: assignedAgentId, usedAssignedAgent: true, usedAfc: false }
    ]));
    referralFindMock.mockReturnValue(buildLeanQuery([
      { _id: referralId, assignedAgent: assignedAgentId, buySideAgent: buySideAgentId, sellSideAgent: assignedAgentId, clientType: 'Both', inboundEmail: { channel: 'AHA' } }
    ]));
    agentFindMock.mockReturnValue(buildLeanQuery([
      { _id: assignedAgentId, ahaDesignation: 'AHA' },
      { _id: buySideAgentId, ahaDesignation: 'AHA_OOS' }
    ]));
    const report = await buildDashboardReport({
      reportName: 'Contracts', reportTimeframe: 'Last week', metrics: ['contracts'], network: 'AHA_OOS',
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
    expect(rows['Referrals entering contract']).toBe('1');
    expect(rows['AHA OOS']).toBe('1');
    expect(rows.AHA).toBe('0');
    expect(rows['Both agent and AFC']).toBe('1');
  });

  it('preserves deal links and agent designation in HTML, text, and CSV while escaping content', async () => {
    const url = 'https://referrio.app/referrals/referral-1#deal-deal-1';
    operationalSectionsMock.mockResolvedValue([{
      id: 'upcomingClosings', title: 'Upcoming closings', windowLabel: 'Next 7 days',
      rows: [{ label: '<script>Client</script>', value: '$1,500', description: 'Agent: Pat & Co · AHA OOS', links: [{ label: 'View deal', url }] }]
    }]);
    const report = await buildDashboardReport({
      reportName: 'Closings', reportTimeframe: 'Last quarter', metrics: ['upcomingClosings'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(operationalSectionsMock).toHaveBeenCalledWith(expect.objectContaining({ upcomingClosingDays: 7 }));
    expect(report.html).not.toContain('<script>');
    expect(report.html).toContain('&lt;script&gt;');
    for (const output of [report.html, report.text, report.csv]) {
      expect(output).toContain(url);
      expect(output).toContain('AHA OOS');
      expect(output).toContain('Next 7 days');
    }
  });


  it('uses publicly hosted brand images and readable channel labels in each format', async () => {
    mockDashboardResponse();
    for (const [network, label] of [['ALL', 'All channels'], ['AHA_OOS', 'AHA OOS']] as const) {
      const report = await buildDashboardReport({
        reportName: 'Preview', reportTimeframe: 'Year to date', metrics: ['closeRate'], network,
        origin: 'http://localhost:3000', auth: { kind: 'cookie', cookie: '' }
      });
      expect(report.html).toContain('src="https://referrio.app/brand/email-icon.png"');
      expect(report.html).toContain('src="https://referrio.app/brand/email-wordmark.png"');
      expect(report.html).not.toContain('src="http://localhost');
      expect(report.html).toContain(`Network: ${label}`);
      expect(report.text).toContain(`Network: ${label}`);
      expect(report.csv).toContain(`"Network","${label}"`);
    }
  });


  it('reports canonical received-period close rates by channel with exact counts and no empty-cohort percentage', async () => {
    const summaries = {
      ALL: { closeRate: 7.5, totalReferrals: 40, cohortClosedDeals: 3 },
      AHA_OOS: { closeRate: 20, totalReferrals: 10, cohortClosedDeals: 2 },
      AHA: { closeRate: 5, totalReferrals: 20, cohortClosedDeals: 1 },
      AGIT: { closeRate: 0, totalReferrals: 0, cohortClosedDeals: 0 }
    };
    global.fetch = jest.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ main: { summary: summaries[new URL(url).searchParams.get('network') as keyof typeof summaries] } })
    })) as unknown as typeof fetch;
    const report = await buildDashboardReport({
      reportName: 'Channel performance', reportTimeframe: 'Last quarter', metrics: ['closeRate'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = report.sections[0].rows;
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      ['Close rate', '7.5%'], ['AHA OOS', '20.0%'], ['AHA', '5.0%'], ['AGIT', '—'], ['Unclassified', '0.0%']
    ]);
    expect(rows.find((row) => row.label === 'AHA OOS')?.description).toBe('Close-rate calculation: 2 closings from 10 referrals received in this period.');
    expect(rows.find((row) => row.label === 'AHA')?.description).toBe('Close-rate calculation: 1 closing from 20 referrals received in this period.');
    expect(rows.find((row) => row.label === 'AGIT')?.description).toBe('No referrals received in this period, so no close rate is available.');
    expect(rows.find((row) => row.label === 'Unclassified')?.description).toBe('Close-rate calculation: 0 closings from 10 referrals received in this period.');
    expect(rows[0].description).toContain('Monthly rates credit the month the referral was received');
    expect(report.sections[0].description).toContain('assigned agent’s designation');
  });

  it('shows 129 period closings separately from the 111 of 635 received-referral close rate in every format', async () => {
    mockDashboardResponse({ main: { summary: {
      totalReferrals: 635,
      cohortClosedDeals: 111,
      closeRate: 111 / 635 * 100,
      dealsClosedInTimeframe: 129,
      dealsClosed: 999
    } } });
    const report = await buildDashboardReport({
      reportName: 'Weekly Performance', reportTimeframe: 'Year to date', metrics: ['closeRate'], network: 'AHA_OOS',
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const row = report.sections[0].rows.find((entry) => entry.label === 'AHA OOS');
    expect(row).toMatchObject({
      value: '17.5%',
      description: '129 deals closed in this period (by closing date). Close-rate calculation: 111 closings from 635 referrals received in this period.'
    });
    for (const output of [report.html, report.text, report.csv]) {
      expect(output).toContain('129 deals closed in this period (by closing date).');
      expect(output).toContain('111 closings from 635 referrals received in this period.');
      expect(output).toContain('17.5%');
      expect(output).not.toContain('111 closed deals / 635 referrals');
      expect(output).not.toContain('999 deals closed');
      expect(output).not.toContain('20.3%');
    }
  });

  it('keeps channel and unclassified period closings visible when their received-referral cohorts are empty', async () => {
    const summaries = {
      ALL: { closeRate: 100, totalReferrals: 1, cohortClosedDeals: 1, dealsClosedInTimeframe: 4 },
      AHA_OOS: { closeRate: 100, totalReferrals: 1, cohortClosedDeals: 1, dealsClosedInTimeframe: 1 },
      AHA: { closeRate: 0, totalReferrals: 0, cohortClosedDeals: 0, dealsClosedInTimeframe: 2 },
      AGIT: { closeRate: 0, totalReferrals: 0, cohortClosedDeals: 0, dealsClosedInTimeframe: 0 }
    };
    global.fetch = jest.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ main: { summary: summaries[new URL(url).searchParams.get('network') as keyof typeof summaries] } })
    })) as unknown as typeof fetch;
    const report = await buildDashboardReport({
      reportName: 'Monthly performance', reportTimeframe: 'This month', metrics: ['closeRate'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows.find((row) => row.label === 'AHA')).toMatchObject({
      value: '—', description: '2 deals closed in this period (by closing date). No referrals received in this period, so no close rate is available.'
    });
    expect(report.sections[0].rows.find((row) => row.label === 'Unclassified')).toMatchObject({
      value: '—', description: '1 deal closed in this period (by closing date). No referrals received in this period, so no close rate is available.'
    });
  });

  it('does not fetch or display other channels when the report is scoped to one channel', async () => {
    mockDashboardResponse();
    const report = await buildDashboardReport({
      reportName: 'AHA performance', reportTimeframe: 'Year to date', metrics: ['closeRate', 'revenue'], network: 'AHA',
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const fetchMock = global.fetch as unknown as jest.Mock;
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('network')).toBe('AHA');
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.has('networkBasis')).toBe(false);
    expect(report.sections[0].rows.map((row) => row.label)).toEqual(['Close rate', 'AHA']);
    expect(report.html).not.toContain('AHA OOS');
    expect(report.text).not.toContain('AGIT');
  });

  it('classifies one latest buy-side contract per referral without combining choices from different deals', async () => {
    const ids = Array.from({ length: 7 }, () => new Types.ObjectId());
    const agentId = new Types.ObjectId();
    const oldDate = new Date('2026-11-24T12:00:00Z');
    const newDate = new Date('2026-11-26T12:00:00Z');
    const payments = [
      { _id: new Types.ObjectId(), referralId: ids[0], underContractDate: oldDate, usedAssignedAgent: true, usedAfc: false, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[0], underContractDate: newDate, usedAssignedAgent: false, usedAfc: true, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[1], underContractDate: newDate, usedAssignedAgent: true, usedAfc: true, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[2], underContractDate: newDate, usedAssignedAgent: false, usedAfc: false, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[3], underContractDate: newDate, usedAssignedAgent: true, usedAfc: null, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[4], underContractDate: newDate, usedAssignedAgent: true, usedAfc: false, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[5], underContractDate: newDate, usedAfc: true, side: 'buy' },
      { _id: new Types.ObjectId(), referralId: ids[6], underContractDate: newDate, usedAssignedAgent: true, usedAfc: true, side: 'sell' },
      { _id: new Types.ObjectId(), referralId: new Types.ObjectId(), underContractDate: newDate, usedAssignedAgent: true, usedAfc: true, side: 'buy' }
    ];
    paymentFindMock.mockReturnValue(buildLeanQuery(payments));
    referralFindMock.mockReturnValue(buildLeanQuery(ids.map((_id) => ({ _id, assignedAgent: agentId, origin: 'admin' }))));
    agentFindMock.mockReturnValue(buildLeanQuery([{ _id: agentId, ahaDesignation: 'AHA' }]));
    const report = await buildDashboardReport({
      reportName: 'New contracts', reportTimeframe: 'Last week', metrics: ['contracts'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
    expect(rows['Referrals entering contract']).toBe('6');
    expect(rows.AHA).toBe('6');
    expect(rows['Agent only']).toBe('1');
    expect(rows['AFC only']).toBe('1');
    expect(rows['Both agent and AFC']).toBe('1');
    expect(rows.Neither).toBe('1');
    expect(rows['Missing information']).toBe('2');
    expect(['Agent only', 'AFC only', 'Both agent and AFC', 'Neither', 'Missing information'].reduce((sum, label) => sum + Number(rows[label]), 0)).toBe(6);
    expect(report.text).toContain('most recent non-terminated contract');
  });

  it('resolves same-date contract ties by creation date then id regardless of query order', async () => {
    const referralId = new Types.ObjectId();
    const agentId = new Types.ObjectId();
    const common = { referralId, agentId, side: 'buy', underContractDate: new Date('2026-11-26'), createdAt: new Date('2026-11-26T12:00:00Z') };
    const payments = [
      { ...common, _id: new Types.ObjectId('000000000000000000000001'), usedAssignedAgent: true, usedAfc: false },
      { ...common, _id: new Types.ObjectId('000000000000000000000002'), usedAssignedAgent: false, usedAfc: true },
      { ...common, _id: new Types.ObjectId('000000000000000000000003'), createdAt: new Date('2026-11-26T11:00:00Z'), usedAssignedAgent: true, usedAfc: true }
    ];
    referralFindMock.mockReturnValue(buildLeanQuery([{ _id: referralId, assignedAgent: agentId }]));
    agentFindMock.mockReturnValue(buildLeanQuery([{ _id: agentId, ahaDesignation: 'AHA' }]));
    for (const ordering of [payments, [...payments].reverse()]) {
      paymentFindMock.mockReturnValue(buildLeanQuery(ordering));
      const report = await buildDashboardReport({
        reportName: 'Contracts', reportTimeframe: 'Last week', metrics: ['contracts'],
        origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
      });
      const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
      expect(rows['Referrals entering contract']).toBe('1');
      expect(rows['AFC only']).toBe('1');
      expect(rows['Both agent and AFC']).toBe('0');
    }
  });

  it('preserves arbitrary section order across grouped windows, operational data, email, and CSV', async () => {
    mockDashboardResponse();
    operationalSectionsMock.mockResolvedValue([
      { id: 'overduePayments', title: 'Overdue referral fee payments', windowLabel: 'As of today', rows: [] },
      { id: 'upcomingClosings', title: 'Upcoming closings', windowLabel: 'Next 7 days', rows: [] }
    ]);
    const metrics = ['upcomingClosings', 'contracts', 'closeRate', 'overduePayments', 'revenue'] as const;
    const report = await buildDashboardReport({
      reportName: 'Custom order', reportTimeframe: 'Year to date', metrics: [...metrics],
      metricSettings: { contracts: { timeframe: 'Last week' } },
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections.map((section) => section.id)).toEqual(metrics);
    for (const output of [report.html, report.text, report.csv]) {
      const indices = report.sections.map((section) => output.indexOf(section.title));
      expect(indices.every((index) => index >= 0)).toBe(true);
      expect(indices).toEqual([...indices].sort((a, b) => a - b));
    }
  });


  it('keeps lost referral reasons in the funnel and excludes its incompatible terminated-referral count', async () => {
    mockDashboardResponse({ main: { funnel: {
      stages: [{ status: 'New Lead', count: 8 }],
      terminal: { lostTotal: 3, terminatedTotal: 1, lostReasons: [
        { label: 'No longer buying', count: 2 }, { label: 'Unresponsive', count: 1 }, { label: 'Unused', count: 0 }
      ] }
    } } });
    const report = await buildDashboardReport({
      reportName: 'Loss reasons', reportTimeframe: 'Year to date', metrics: ['funnel'], network: 'AHA_OOS',
      metricSettings: { funnel: { timeframe: 'Last quarter' } },
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows).toEqual([
      { label: 'New Lead', value: '8' },
      { label: 'Lost (total)', value: '3' },
      { label: 'Lost reason: No longer buying', value: '2 referrals' },
      { label: 'Lost reason: Unresponsive', value: '1 referral' }
    ]);
    const fetchMock = global.fetch as unknown as jest.Mock;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('network')).toBe('AHA_OOS');
    expect(report.sections[0].windowLabel).toContain('Last quarter');
    expect(referralFindMock).not.toHaveBeenCalled();
    for (const output of [report.html, report.text, report.csv]) {
      expect(output).toContain('Lost reason: No longer buying');
      expect(output).toContain('Lost reason: Unresponsive');
      expect(output).not.toContain('Unused');
    }
  });

  it('shows termination reasons, deal details and unrecorded reasons without changing canonical totals', async () => {
    mockDashboardResponse({ main: { terminatedDeals: {
      totalDeals: 3,
      totalLostReferralFeeCents: 90_000,
      breakdown: [{ label: 'Inspection', value: 1 }, { label: 'Financing', value: 1 }],
      deals: [
        { id: 'deal-1', referralId: 'referral-1', borrowerName: 'Jamie Buyer', reasonLabel: 'Financing', lostReferralFeeCents: 60_000 },
        { id: 'deal-2', referralId: 'referral-2', borrowerName: '<Client & Co>', reasonLabel: 'Inspection', lostReferralFeeCents: 30_000 },
        { id: 'deal-3', referralId: 'referral-3', borrowerName: 'Pat Buyer', reasonLabel: 'Unknown', lostReferralFeeCents: 0 }
      ]
    } } });
    const report = await buildDashboardReport({
      reportName: 'Terminations', reportTimeframe: 'Last week', metrics: ['termination'], network: 'AHA',
      origin: 'http://localhost:3000', auth: { kind: 'cookie', cookie: '' }
    });
    const rows = Object.fromEntries(report.sections[0].rows.map((row) => [row.label, row.value]));
    expect(rows['Terminated deals (total)']).toBe('3');
    expect(rows['Lost referral fees (total)']).toBe('$900');
    expect(rows['Termination reason: Inspection']).toBe('1 deal');
    expect(rows['Termination reason: Financing']).toBe('1 deal');
    expect(rows['Termination reason: Reason not recorded']).toBe('1 deal');
    expect(rows['Deal: Jamie Buyer']).toBe('Financing');
    expect(rows['Deal: Pat Buyer']).toBe('Reason not recorded');
    expect(report.html).toContain('&lt;Client &amp; Co&gt;');
    expect(report.html).not.toContain('<Client & Co>');
    expect(paymentFindMock).not.toHaveBeenCalled();
    for (const output of [report.html, report.text, report.csv]) {
      expect(output).toContain('Termination reason: Financing');
      expect(output).toContain('Deal: Jamie Buyer');
      expect(output).toContain('Lost referral fee: $600');
      expect(output).toContain('https://referrio.app/referrals/referral-1#deal-deal-1');
    }
  });

  it('keeps empty termination reports empty and handles missing reasons on older canonical payloads', async () => {
    mockDashboardResponse({ main: { terminatedDeals: { totalDeals: 0, breakdown: [], totalLostReferralFeeCents: 0 }, funnel: { terminal: { lostTotal: 2, terminatedTotal: 0 } } } });
    const report = await buildDashboardReport({
      reportName: 'No terminations', reportTimeframe: 'This month', metrics: ['funnel', 'termination'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows).toContainEqual({ label: 'Lost (total)', value: '2' });
    expect(report.sections[0].rows.some((row) => row.label.startsWith('Lost reason:'))).toBe(false);
    expect(report.sections[1].rows).toEqual([]);
    expect(report.text).toContain('No terminated deals in this period.');
  });

  it('reports termination events only in the termination module even when the funnel has a smaller cohort total', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T19:00:00Z'));
    try {
      mockDashboardResponse({ main: {
        funnel: { stages: [{ status: 'New Lead', count: 166 }], terminal: { lostTotal: 35, terminatedTotal: 1 } },
        terminatedDeals: { totalDeals: 3, totalLostReferralFeeCents: 81_200, estimatedDateDeals: 1,
          breakdown: [{ label: 'Inspection', value: 2 }, { label: 'Changed Mind', value: 1 }] }
      } });
      const report = await buildDashboardReport({
        reportName: 'Weekly', reportTimeframe: 'Last week', metrics: ['funnel', 'termination'],
        metricSettings: { funnel: { timeframe: 'Last 90 days' } },
        origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
      });
      expect(report.sections[0].windowLabel).toBe('Last 90 days · Sep 10, 2026 – Dec 8, 2026');
      expect(report.sections[1].windowLabel).toBe('Last week · Nov 30, 2026 – Dec 6, 2026');
      expect(report.sections[0].rows.some(({ label }) => label.includes('Terminated'))).toBe(false);
      expect(report.sections[1].rows).toContainEqual({ label: 'Terminated deals (total)', value: '3' });
      for (const output of [report.html, report.text, report.csv]) {
        expect(output).not.toContain('Terminated (total)');
        expect(output).toContain('1 older deal uses a fallback date');
        expect(output).toContain('regardless of when the referral was received');
      }
    } finally { jest.useRealTimers(); }
  });

  it('distinguishes no eligible closings from a zero attach rate and explains missing choices', async () => {
    mockDashboardResponse({ main: { summary: { attachRates: {
      afc: { eligibleDeals: 3, attachedDeals: 1, outsideDeals: 1, missingInformationDeals: 1, rate: 50 },
      aha: { eligibleDeals: 0, attachedDeals: 0, outsideDeals: 0, missingInformationDeals: 0, rate: null },
      ahaOos: { eligibleDeals: 1, attachedDeals: 0, outsideDeals: 1, missingInformationDeals: 0, rate: 0 },
      agit: { eligibleDeals: 1, attachedDeals: 0, outsideDeals: 0, missingInformationDeals: 1, rate: null }
    } } } });
    const report = await buildDashboardReport({
      reportName: 'Attach', reportTimeframe: 'This month', metrics: ['attachRate'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows.map(({ value }) => value)).toEqual(['50.0%', '—', '0.0%', '—']);
    expect(report.text).toContain('1 of 2 closed deals with a recorded lender choice; 1 used an outside lender. 1 missing lender choice');
    expect(report.text).toContain('No eligible deals closed in this period.');
  });

  it('keeps a current pipeline snapshot separate from period totals and received-cohort metrics', async () => {
    mockDashboardResponse({ main: { summary: {
      activePipeline: 13, dealsUnderContract: 13, pipelineValueCents: 1,
      dealsClosedInTimeframe: 2,
      currentPipeline: { shoppingReferrals: 4, underContractDeals: 7, valueCents: 320_469_400 }
    } } });
    const report = await buildDashboardReport({
      reportName: 'Pipeline', reportTimeframe: 'This month', metrics: ['deals'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows.map(({ value }) => value)).toEqual(['2', '4', '7', '$3,204,694']);
    expect(report.text).not.toContain('Active pipeline');
    expect(report.text).toContain('regardless of referral or contract date');
  });

  it('retains received revenue with an unknown state so geographic totals reconcile', async () => {
    mockDashboardResponse({ main: { revenueByState: [
      { label: 'CO', value: 800_000 }, { label: 'Unknown', value: 200_000 }, { label: 'GA', value: 0 }
    ] } });
    const report = await buildDashboardReport({
      reportName: 'States', reportTimeframe: 'This month', metrics: ['geography'],
      origin: 'https://referrio.app', auth: { kind: 'cookie', cookie: '' }
    });
    expect(report.sections[0].rows).toEqual([
      { label: 'CO', value: '$8,000' }, { label: 'State not recorded', value: '$2,000' }
    ]);
  });

});
