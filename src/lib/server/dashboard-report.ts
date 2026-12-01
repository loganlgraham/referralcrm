import { Types } from 'mongoose';

import { Referral } from '@/models/referral';
import { Payment } from '@/models/payment';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { escapeHtml } from '@/lib/email-templates/escape';
import { renderEmailHtml } from '@/lib/email-templates/layout';
import { EMAIL_COLORS, EMAIL_FONT_STACK } from '@/lib/email-templates/tokens';
import { getReferralDesignation as sharedGetReferralDesignation } from '@/lib/server/referral-designation';
import { resolveDealSideForMetrics } from '@/lib/server/referral-sides';
import { resolveOriginalLenderId } from '@/lib/server/referral-transfer';

import {
  DASHBOARD_REPORT_METRICS,
  describeReportWindow,
  resolveReportDateRange,
  type DashboardReportMetricId,
  type DashboardReportOptions,
  type DashboardReportTimeframe,
  type NetworkFilter
} from '@/lib/dashboard-report-config';
import { buildOperationalReportSections } from '@/lib/server/dashboard-report-operations';

export { DASHBOARD_REPORT_METRICS } from '@/lib/dashboard-report-config';
export type { DashboardReportMetricId, DashboardReportTimeframe, NetworkFilter } from '@/lib/dashboard-report-config';

const METRIC_LABEL_MAP = Object.fromEntries(
  DASHBOARD_REPORT_METRICS.map((metric) => [metric.id, metric.label])
) as Record<DashboardReportMetricId, string>;

export type BuildDashboardReportInput = DashboardReportOptions & {
  reportName: string;
  reportTimeframe: DashboardReportTimeframe | string;
  customStartDate?: string;
  customEndDate?: string;
  metrics: DashboardReportMetricId[];
  network?: NetworkFilter;
  /** Public origin for internal /api/dashboard fetch. */
  origin: string;
  /** Auth context used to call /api/dashboard. */
  auth: { kind: 'cookie'; cookie: string } | { kind: 'cron'; cronSecret: string };
};

export type ReportRow = {
  label: string;
  value: string;
  description?: string;
  links?: { label: string; url: string }[];
};
export type ReportSection = {
  id: DashboardReportMetricId;
  title: string;
  rows: ReportRow[];
  emptyMessage?: string;
  windowLabel?: string;
};

export type BuildDashboardReportResult = {
  reportName: string;
  windowLabel: string;
  range: { start: Date | null; end: Date | null };
  sections: ReportSection[];
  html: string;
  text: string;
  csv: string;
};

type DashboardApiResponse = {
  main?: {
    summary?: {
      totalReferrals?: number;
      dealsClosed?: number;
      dealsClosedInTimeframe?: number;
      dealsUnderContract?: number;
      pendingClosings?: number;
      closeRate?: number;
      cohortClosedDeals?: number;
      activePipeline?: number;
      expectedRevenueCents?: number;
      realizedRevenueCents?: number;
      generatedRevenueCents?: number;
      pipelineValueCents?: number;
      lostReferrals?: number;
      afcAttachRate?: number;
      afcDealsLost?: number;
      ahaAttachRate?: number;
      ahaDealsLost?: number;
      ahaOosAttachRate?: number;
      ahaOosDealsLost?: number;
    };
    funnel?: {
      stages?: {
        status: string;
        count: number;
        conversionFromPrevious?: number | null;
        dropOffPercent?: number | null;
        avgDaysInStage?: number | null;
      }[];
      terminal?: { lostTotal?: number; terminatedTotal?: number; lostReasons?: { label: string; count: number }[] };
    };
    revenueByState?: { label: string; value: number }[];
    trends?: {
      revenue?: { key: string; label: string; value: number }[];
    };
    terminatedDeals?: {
      breakdown?: { label: string; value: number; percentage?: number }[];
      totalDeals?: number;
      totalLostReferralFeeCents?: number;
      deals?: {
        id: string;
        referralId?: string;
        borrowerName?: string;
        reasonKey?: string;
        reasonLabel?: string;
        lostReferralFeeCents?: number;
      }[];
    };
  };
};

function formatCents(cents: number | null | undefined): string {
  if (!cents) return '$0';
  return `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function formatPercent(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '0.0%';
  return `${value.toFixed(1)}%`;
}

function buildDashboardApiUrl(input: BuildDashboardReportInput, range: ReportRange): URL {
  const url = new URL(`${input.origin.replace(/\/$/, '')}/api/dashboard`);
  const dashboardKey = input.reportTimeframe === 'All' ? 'all' : 'custom';
  url.searchParams.set('timeframe', dashboardKey);
  url.searchParams.set('network', input.network ?? 'ALL');

  if (dashboardKey === 'custom') {
    if (range.start) url.searchParams.set('start', range.start.toISOString());
    if (range.end) url.searchParams.set('end', range.end.toISOString());
  }

  return url;
}

function buildDashboardAuthHeaders(input: BuildDashboardReportInput): Record<string, string> {
  const headers: Record<string, string> = {};
  if (input.auth.kind === 'cookie') {
    headers.cookie = input.auth.cookie;
  } else {
    headers.authorization = `Bearer ${input.auth.cronSecret}`;
  }
  return headers;
}

async function fetchDashboardDataViaInternalRoute(
  input: BuildDashboardReportInput,
  url: URL
): Promise<DashboardApiResponse> {
  const [{ GET }, { NextRequest }] = await Promise.all([
    import('@/app/api/dashboard/route'),
    import('next/server')
  ]);

  const request = new NextRequest(url.toString(), {
    method: 'GET',
    headers: buildDashboardAuthHeaders(input)
  });
  const response = await GET(request);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Failed to load dashboard data (${response.status}): ${body}`);
  }
  return (await response.json()) as DashboardApiResponse;
}

async function fetchDashboardDataViaHttp(
  input: BuildDashboardReportInput,
  url: URL
): Promise<DashboardApiResponse> {
  const response = await fetch(url.toString(), {
    headers: buildDashboardAuthHeaders(input),
    cache: 'no-store'
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Failed to load dashboard data (${response.status}): ${body}`);
  }
  return (await response.json()) as DashboardApiResponse;
}

async function fetchDashboardData(input: BuildDashboardReportInput, range: ReportRange): Promise<DashboardApiResponse> {
  const url = buildDashboardApiUrl(input, range);

  // Vercel can challenge server-to-server fetches to the public deployment URL.
  // Prefer an in-process route invocation in that environment.
  if (process.env.VERCEL === '1') {
    try {
      return await fetchDashboardDataViaInternalRoute(input, url);
    } catch (error) {
      console.warn(
        'Internal dashboard route invocation failed; falling back to HTTP fetch.',
        error
      );
    }
  }

  return fetchDashboardDataViaHttp(input, url);
}

type ReferralLite = {
  _id: Types.ObjectId;
  status?: string;
  org?: 'AFC' | 'AHA';
  ahaBucket?: 'AHA' | 'AHA_OOS' | null;
  origin?: string;
  lender?: Types.ObjectId | null;
  assignedAgent?: Types.ObjectId | null;
  buySideAgent?: Types.ObjectId | null;
  sellSideAgent?: Types.ObjectId | null;
  inboundEmail?: { channel?: string | null; routeHint?: string | null; messageId?: string | null };
  dealSide?: 'buy' | 'sell' | null;
  clientType?: string | null;
};

type ReportRange = { start: Date | null; end: Date | null };
type Designation = 'AHA' | 'AHA_OOS' | 'AGIT';
type ChannelCounts = Record<'AHA' | 'AHA OOS' | 'AGIT' | 'Unclassified', number>;

function referralDateFilter(range: ReportRange): Record<string, unknown> {
  const anchor = { $min: ['$createdAt', { $ifNull: ['$referralDate', '$createdAt'] }] };
  const conditions = [];
  if (range.start) conditions.push({ $gte: [anchor, range.start] });
  if (range.end) conditions.push({ $lte: [anchor, range.end] });
  return conditions.length ? { $expr: { $and: conditions } } : {};
}

async function loadDesignationMap(referrals: ReferralLite[]): Promise<Map<string, Designation | null>> {
  const ids = new Set(referrals.flatMap((referral) =>
    [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent]
      .flatMap((id) => id ? [id.toString()] : [])
  ));
  if (!ids.size) return new Map();
  const agents = await Agent.find({ _id: { $in: Array.from(ids, (id) => new Types.ObjectId(id)) } })
    .select('ahaDesignation')
    .lean<{ _id: Types.ObjectId; ahaDesignation?: Designation | null }[]>();
  return new Map(agents.map((agent) => [agent._id.toString(), agent.ahaDesignation ?? null]));
}

function matchesNetwork(designation: Designation | null, network: NetworkFilter): boolean {
  return network === 'ALL' || designation === network;
}

function channelLabel(designation: Designation | null): keyof ChannelCounts {
  if (designation === 'AHA_OOS') return 'AHA OOS';
  return designation ?? 'Unclassified';
}

async function buildNetworkBreakdown(
  range: ReportRange,
  network: NetworkFilter
): Promise<Record<'AHA' | 'AHA OOS' | 'AGIT' | 'Unpaired', number>> {
  const referrals = await Referral.find({ deletedAt: null, ...referralDateFilter(range) })
    .select('lender ahaBucket org origin inboundEmail.channel inboundEmail.routeHint inboundEmail.messageId assignedAgent buySideAgent sellSideAgent')
    .lean<ReferralLite[]>();
  const designationMap = await loadDesignationMap(referrals);

  const buckets: Record<'AHA' | 'AHA OOS' | 'AGIT' | 'Unpaired', number> = {
    AHA: 0,
    'AHA OOS': 0,
    AGIT: 0,
    Unpaired: 0
  };

  for (const referral of referrals) {
    const designation = sharedGetReferralDesignation(referral, designationMap);
    if (!matchesNetwork(designation, network)) continue;
    if (!referral.lender) {
      buckets.Unpaired += 1;
      continue;
    }
    if (designation === 'AHA_OOS') {
      buckets['AHA OOS'] += 1;
      continue;
    }
    if (designation === 'AHA') {
      buckets.AHA += 1;
      continue;
    }
    if (designation === 'AGIT') {
      buckets.AGIT += 1;
      continue;
    }
    // Strict AGIT mode: paired referrals without an AHA/AHA_OOS/AGIT signal are not counted.
  }

  return buckets;
}

type LenderLite = { _id: Types.ObjectId; name: string };

type McTransferCounts = {
  byMc: { name: string; transfers: number }[];
  byChannel: ChannelCounts;
  total: number;
};

async function buildMcTransfers(range: ReportRange, network: NetworkFilter): Promise<McTransferCounts> {
  // One received referral is one transfer. Reassignment never creates another transfer.
  const transferReferrals = await Referral.find({
    deletedAt: null,
    origin: 'admin',
    lender: { $ne: null },
    ...referralDateFilter(range)
  })
    .select('lender audit ahaBucket org origin inboundEmail assignedAgent buySideAgent sellSideAgent')
    .lean<(ReferralLite & { audit?: Parameters<typeof resolveOriginalLenderId>[0]['audit'] })[]>();
  const designationMap = await loadDesignationMap(transferReferrals);
  const byChannel: ChannelCounts = { AHA: 0, 'AHA OOS': 0, AGIT: 0, Unclassified: 0 };
  const counts = new Map<string, number>();
  for (const referral of transferReferrals) {
    const designation = sharedGetReferralDesignation(referral, designationMap);
    if (!matchesNetwork(designation, network)) continue;
    const originalLenderId = resolveOriginalLenderId(referral);
    if (!originalLenderId) continue;
    counts.set(originalLenderId, (counts.get(originalLenderId) ?? 0) + 1);
    byChannel[channelLabel(designation)] += 1;
  }
  if (!counts.size) return { byMc: [], byChannel, total: 0 };
  const lenders = await LenderMC.find({ _id: { $in: Array.from(counts.keys(), (id) => new Types.ObjectId(id)) } })
    .select('name')
    .lean<LenderLite[]>();
  const nameMap = new Map(lenders.map((lender) => [lender._id.toString(), lender.name]));
  return {
    byMc: Array.from(counts, ([id, transfers]) => ({ name: nameMap.get(id) ?? 'Unknown MC', transfers }))
      .sort((a, b) => b.transfers - a.transfers || a.name.localeCompare(b.name)),
    byChannel,
    total: Object.values(byChannel).reduce((sum, count) => sum + count, 0)
  };
}

type UnderContractCounts = {
  withAssignedAgent: number;
  total: number;
  attachedByDesignation: ChannelCounts;
  byChannel: ChannelCounts;
  participation: ContractParticipationCounts;
};

type ContractParticipationCounts = Record<'agentOnly' | 'afcOnly' | 'both' | 'neither' | 'missing', number>;
const EMPTY_CONTRACT_PARTICIPATION: ContractParticipationCounts = { agentOnly: 0, afcOnly: 0, both: 0, neither: 0, missing: 0 };

type ContractPayment = {
  _id?: Types.ObjectId;
  referralId: Types.ObjectId;
  usedAssignedAgent?: boolean | null;
  usedAfc?: boolean | null;
  agentId?: Types.ObjectId | null;
  side?: 'buy' | 'sell' | null;
  underContractDate?: Date | string | null;
  createdAt?: Date | string | null;
};

function contractTimestamp(value: Date | string | null | undefined): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Most recent contract in the chosen window; creation date and id make ties stable. */
function compareContracts(left: ContractPayment, right: ContractPayment): number {
  return contractTimestamp(left.underContractDate) - contractTimestamp(right.underContractDate)
    || contractTimestamp(left.createdAt) - contractTimestamp(right.createdAt)
    || (left._id?.toString() ?? '').localeCompare(right._id?.toString() ?? '');
}

function contractParticipation(payment: ContractPayment): keyof ContractParticipationCounts {
  if (typeof payment.usedAssignedAgent !== 'boolean' || typeof payment.usedAfc !== 'boolean') return 'missing';
  if (payment.usedAssignedAgent && payment.usedAfc) return 'both';
  if (payment.usedAssignedAgent) return 'agentOnly';
  if (payment.usedAfc) return 'afcOnly';
  return 'neither';
}

const EMPTY_ATTACHED_BY_DESIGNATION: UnderContractCounts['attachedByDesignation'] = {
  AHA: 0,
  'AHA OOS': 0,
  AGIT: 0,
  Unclassified: 0
};

async function countReferralsEnteredUnderContract(range: ReportRange, network: NetworkFilter): Promise<UnderContractCounts> {
  const dateFilter: Record<string, unknown> =
    !range.start && !range.end
      ? { underContractDate: { $ne: null } }
      : (() => {
          const window: Record<string, Date> = {};
          if (range.start) window.$gte = range.start;
          if (range.end) window.$lte = range.end;
          return { underContractDate: window };
        })();
  // Terminated deals that once went under contract are not "entered under
  // contract" outcomes for the report.
  const filter = { ...dateFilter, status: { $ne: 'terminated' } };

  const payments = await Payment.find(filter)
    .select('_id referralId usedAssignedAgent usedAfc agentId side underContractDate createdAt')
    .lean<ContractPayment[]>();

  if (payments.length === 0) {
    return {
      withAssignedAgent: 0,
      total: 0,
      participation: { ...EMPTY_CONTRACT_PARTICIPATION },
      byChannel: { ...EMPTY_ATTACHED_BY_DESIGNATION },
      attachedByDesignation: { ...EMPTY_ATTACHED_BY_DESIGNATION }
    };
  }

  const referralIdStrings = Array.from(new Set(payments.map((p) => p.referralId.toString())));
  const referrals = referralIdStrings.length
    ? await Referral.find({
        _id: { $in: referralIdStrings.map((id) => new Types.ObjectId(id)) },
        deletedAt: null
      })
        .select('assignedAgent buySideAgent sellSideAgent dealSide clientType inboundEmail ahaBucket org origin lender')
        .lean<ReferralLite[]>()
    : [];
  const referralById = new Map(referrals.map((referral) => [referral._id.toString(), referral]));
  const assignedAgentByReferral = new Map<string, string | null>(
    referrals.map((r) => [r._id.toString(), r.assignedAgent?.toString() ?? null])
  );
  const sideContextByReferral = new Map<
    string,
    { dealSide: 'buy' | 'sell' | null; clientType: string | null }
  >(
    referrals.map((r) => [
      r._id.toString(),
      { dealSide: r.dealSide ?? null, clientType: r.clientType ?? null }
    ])
  );

  // MC/report under-contract KPIs are buy-side only: sell-side payment rows
  // (Seller referrals or the sell side of a Both referral) are excluded.
  const buySidePayments = payments.filter((p) => {
    const context = sideContextByReferral.get(p.referralId.toString());
    const side = resolveDealSideForMetrics(
      p.side ?? null,
      context?.dealSide ?? null,
      context?.clientType ?? null
    );
    return referralById.has(p.referralId.toString()) && side !== 'sell';
  });
  if (buySidePayments.length === 0) {
    return {
      withAssignedAgent: 0,
      total: 0,
      participation: { ...EMPTY_CONTRACT_PARTICIPATION },
      byChannel: { ...EMPTY_ATTACHED_BY_DESIGNATION },
      attachedByDesignation: { ...EMPTY_ATTACHED_BY_DESIGNATION }
    };
  }

  // A referral may re-contract. Pick one real deal; never combine the agent
  // answer from one deal with the lender answer from another to manufacture "both".
  const latestByReferral = new Map<string, ContractPayment>();
  for (const payment of buySidePayments) {
    const id = payment.referralId.toString();
    const existing = latestByReferral.get(id);
    if (!existing || compareContracts(payment, existing) > 0) latestByReferral.set(id, payment);
  }

  const agentIds = new Set<string>(referrals.flatMap((referral) =>
    [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent].flatMap((id) => id ? [id.toString()] : [])
  ));
  for (const p of buySidePayments) {
    if (p.agentId) agentIds.add(p.agentId.toString());
    const fallback = assignedAgentByReferral.get(p.referralId.toString());
    if (fallback) agentIds.add(fallback);
  }

  const agents = agentIds.size
    ? await Agent.find({ _id: { $in: Array.from(agentIds, (id) => new Types.ObjectId(id)) } })
        .select('ahaDesignation')
        .lean<{ _id: Types.ObjectId; ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null }[]>()
    : [];
  const designationByAgent = new Map<string, 'AHA' | 'AHA_OOS' | 'AGIT' | null>(
    agents.map((a) => [a._id.toString(), a.ahaDesignation ?? null])
  );

  const totalIds = new Set<string>();
  const participation: ContractParticipationCounts = { ...EMPTY_CONTRACT_PARTICIPATION };
  const byChannel: ChannelCounts = { ...EMPTY_ATTACHED_BY_DESIGNATION };
  const attachedByReferral = new Map<string, 'AHA' | 'AHA_OOS' | 'AGIT' | null>();
  for (const p of latestByReferral.values()) {
    const refId = p.referralId.toString();
    const referral = referralById.get(refId);
    const referralChannel = referral ? sharedGetReferralDesignation(referral, designationByAgent) : null;
    if (!matchesNetwork(referralChannel, network)) continue;
    if (!totalIds.has(refId)) byChannel[channelLabel(referralChannel)] += 1;
    totalIds.add(refId);
    participation[contractParticipation(p)] += 1;
    if (!p.usedAssignedAgent) continue;
    const agentId = p.agentId?.toString() ?? assignedAgentByReferral.get(refId) ?? null;
    const designation = agentId ? designationByAgent.get(agentId) ?? null : null;
    if (!attachedByReferral.has(refId)) {
      attachedByReferral.set(refId, designation);
    } else if (attachedByReferral.get(refId) == null && designation) {
      attachedByReferral.set(refId, designation);
    }
  }

  const attachedByDesignation = { ...EMPTY_ATTACHED_BY_DESIGNATION };
  for (const des of attachedByReferral.values()) {
    if (des === 'AHA') attachedByDesignation.AHA += 1;
    else if (des === 'AHA_OOS') attachedByDesignation['AHA OOS'] += 1;
    else if (des === 'AGIT') attachedByDesignation.AGIT += 1;
    // Referrals attached to an agent we can't classify still count toward the
    // parent row; surface them so sub-rows reconcile to the total.
    else attachedByDesignation.Unclassified += 1;
  }

  return {
    withAssignedAgent: attachedByReferral.size,
    total: totalIds.size,
    participation,
    byChannel,
    attachedByDesignation
  };
}

type DashboardSummary = NonNullable<NonNullable<DashboardApiResponse['main']>['summary']>;

function closeRateRow(label: string, summary: DashboardSummary, explain = false): ReportRow {
  const referrals = summary.totalReferrals ?? 0;
  if (referrals === 0) return { label, value: '—', description: 'No referrals received in this period.' };
  const counts = summary.cohortClosedDeals == null
    ? `${referrals} referrals received in this period.`
    : `${summary.cohortClosedDeals} closed deal${summary.cohortClosedDeals === 1 ? '' : 's'} / ${referrals} referral${referrals === 1 ? '' : 's'}`;
  return {
    label,
    value: formatPercent(summary.closeRate),
    description: explain ? `${counts}. Closed deals using the assigned agent, from referrals received in this period, regardless of closing date.` : counts
  };
}

function describeTerminationReason(reason: string | undefined): string {
  const label = reason?.trim();
  return !label || label.toLowerCase() === 'unknown' ? 'Reason not recorded' : label;
}

function buildSections(args: {
  metrics: DashboardReportMetricId[];
  dashboard: DashboardApiResponse;
  closeRateByChannel: { network: Designation; summary: DashboardSummary }[];
  network: Record<'AHA' | 'AHA OOS' | 'AGIT' | 'Unpaired', number>;
  mcTransfers: McTransferCounts;
  underContract: UnderContractCounts;
}): ReportSection[] {
  const summary = args.dashboard.main?.summary ?? {};
  const sections: ReportSection[] = [];

  for (const metric of args.metrics) {
    switch (metric) {
      case 'closeRate': {
        sections.push({
          id: metric,
          title: METRIC_LABEL_MAP[metric],
          rows: [
            closeRateRow('Close rate', summary, true),
            ...args.closeRateByChannel.map((entry) => closeRateRow(channelLabel(entry.network), entry.summary)),
            { label: 'Referrals received', value: String(summary.totalReferrals ?? 0) }
          ]
        });
        break;
      }
      case 'contracts': {
        sections.push({
          id: metric,
          title: METRIC_LABEL_MAP[metric],
          rows: [
            { label: 'Referrals entering contract', value: String(args.underContract.total), description: 'One buy-side referral per period, using its most recent non-terminated contract in this window.' },
            ...Object.entries(args.underContract.byChannel)
              .filter(([channel, count]) => channel !== 'Unclassified' || count > 0)
              .map(([label, count]) => ({ label, value: String(count) })),
            { label: 'Agent only', value: String(args.underContract.participation.agentOnly), description: 'Using the assigned agent and an outside lender.' },
            { label: 'AFC only', value: String(args.underContract.participation.afcOnly), description: 'Using AFC and an outside agent.' },
            { label: 'Both agent and AFC', value: String(args.underContract.participation.both) },
            ...(args.underContract.participation.neither > 0 ? [{ label: 'Neither', value: String(args.underContract.participation.neither) }] : []),
            ...(args.underContract.participation.missing > 0 ? [{ label: 'Missing information', value: String(args.underContract.participation.missing), description: 'Agent or lender choice has not been recorded.' }] : [])
          ]
        });
        break;
      }
      case 'summary': {
        sections.push({
          id: 'summary',
          title: METRIC_LABEL_MAP.summary,
          rows: [
            { label: 'Total referrals', value: String(summary.totalReferrals ?? 0) },
            { label: 'Deals closed (in period)', value: String(summary.dealsClosedInTimeframe ?? summary.dealsClosed ?? 0) },
            {
              label: 'Referrals that entered Under Contract (used assigned agent)',
              value: String(args.underContract.withAssignedAgent)
            },
            { label: '  - AHA', value: String(args.underContract.attachedByDesignation.AHA) },
            { label: '  - AHA OOS', value: String(args.underContract.attachedByDesignation['AHA OOS']) },
            { label: '  - AGIT', value: String(args.underContract.attachedByDesignation.AGIT) },
            ...(args.underContract.attachedByDesignation.Unclassified > 0
              ? [
                  {
                    label: '  - Unclassified',
                    value: String(args.underContract.attachedByDesignation.Unclassified)
                  }
                ]
              : []),
            {
              label: 'Referrals that entered Under Contract (total)',
              value: String(args.underContract.total)
            },
            { label: 'Close rate', value: formatPercent(summary.closeRate) },
            { label: 'Revenue received', value: formatCents(summary.realizedRevenueCents) },
            { label: 'Outstanding revenue (owed)', value: formatCents(summary.expectedRevenueCents) }
          ]
        });
        break;
      }
      case 'revenue': {
        const trend = args.dashboard.main?.trends?.revenue ?? [];
        sections.push({
          id: 'revenue',
          title: METRIC_LABEL_MAP.revenue,
          rows: trend.length
            ? trend.map((point) => ({ label: point.label, value: formatCents(point.value) }))
            : [],
          emptyMessage: 'No revenue received in this period.'
        });
        break;
      }
      case 'deals': {
        sections.push({
          id: 'deals',
          title: METRIC_LABEL_MAP.deals,
          rows: [
            { label: 'Active pipeline', value: String(summary.activePipeline ?? 0) },
            { label: 'Currently under contract', value: String(summary.dealsUnderContract ?? 0) },
            { label: 'Closed deals (in period)', value: String(summary.dealsClosedInTimeframe ?? summary.dealsClosed ?? 0) },
            { label: 'Pipeline value', value: formatCents(summary.pipelineValueCents) }
          ]
        });
        break;
      }
      case 'funnel': {
        const stages = args.dashboard.main?.funnel?.stages ?? [];
        const terminal = args.dashboard.main?.funnel?.terminal ?? {};
        const stageRows = stages.map((stage, index) => {
          const extras: string[] = [];
          if (index > 0 && stage.conversionFromPrevious != null) {
            extras.push(`${stage.conversionFromPrevious.toFixed(0)}% conv`);
          }
          if (stage.avgDaysInStage != null) {
            extras.push(`avg ${stage.avgDaysInStage}d → next`);
          }
          const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';
          return { label: stage.status, value: `${stage.count}${suffix}` };
        });
        const terminalRows = [
          { label: 'Lost (total)', value: String(terminal.lostTotal ?? 0) },
          ...(terminal.lostReasons ?? [])
            .filter((reason) => reason.count > 0 && reason.label.trim())
            .map((reason) => ({ label: `Lost reason: ${reason.label}`, value: `${reason.count} referral${reason.count === 1 ? '' : 's'}` })),
          { label: 'Terminated (total)', value: String(terminal.terminatedTotal ?? 0) }
        ];
        sections.push({
          id: 'funnel',
          title: METRIC_LABEL_MAP.funnel,
          rows: [...stageRows, ...terminalRows],
          emptyMessage: 'No funnel data available.'
        });
        break;
      }
      case 'attachRate': {
        sections.push({
          id: 'attachRate',
          title: METRIC_LABEL_MAP.attachRate,
          rows: [
            { label: 'AFC attach rate', value: formatPercent(summary.afcAttachRate) },
            { label: 'AFC deals lost (used outside lender)', value: String(summary.afcDealsLost ?? 0) },
            { label: 'AHA agent attach rate', value: formatPercent(summary.ahaAttachRate) },
            { label: 'AHA deals lost (used outside agent)', value: String(summary.ahaDealsLost ?? 0) },
            { label: 'AHA OOS agent attach rate', value: formatPercent(summary.ahaOosAttachRate) },
            { label: 'AHA OOS deals lost (used outside agent)', value: String(summary.ahaOosDealsLost ?? 0) }
          ]
        });
        break;
      }
      case 'preApprovals': {
        sections.push({
          id: 'preApprovals',
          title: METRIC_LABEL_MAP.preApprovals,
          rows: [
            { label: 'Total transfers', value: String(args.mcTransfers.total) },
            ...Object.entries(args.mcTransfers.byChannel)
              .filter(([channel, count]) => channel !== 'Unclassified' || count > 0)
              .map(([label, count]) => ({ label, value: String(count) })),
            ...args.mcTransfers.byMc.map((entry) => ({
              label: entry.name,
              value: `${entry.transfers} transfer${entry.transfers === 1 ? '' : 's'}`
            }))
          ],
          emptyMessage: 'No mortgage consultant transfers in this period.'
        });
        break;
      }
      case 'geography': {
        const entries = (args.dashboard.main?.revenueByState ?? [])
          .filter((entry) => entry.value > 0 && entry.label && entry.label.toUpperCase() !== 'UNKNOWN')
          .sort((a, b) => b.value - a.value);
        sections.push({
          id: 'geography',
          title: METRIC_LABEL_MAP.geography,
          rows: entries.map((entry) => ({ label: entry.label, value: formatCents(entry.value) })),
          emptyMessage: 'No revenue received in this period.'
        });
        break;
      }
      case 'network': {
        const ordered: Array<keyof typeof args.network> = ['AHA', 'AHA OOS', 'AGIT', 'Unpaired'];
        sections.push({
          id: 'network',
          title: METRIC_LABEL_MAP.network,
          rows: ordered.map((bucket) => ({ label: bucket, value: String(args.network[bucket]) }))
        });
        break;
      }
      case 'termination': {
        const terminated = args.dashboard.main?.terminatedDeals;
        const breakdown = (terminated?.breakdown ?? []).filter((reason) => reason.value > 0 && reason.label.trim());
        const deals = terminated?.deals ?? [];
        const classifiedTotal = breakdown.reduce((sum, reason) => sum + reason.value, 0);
        const totalDeals = terminated?.totalDeals ?? (deals.length || classifiedTotal);
        const totalLost = terminated?.totalLostReferralFeeCents ?? 0;
        const reasonCounts = new Map<string, number>();
        for (const reason of breakdown) {
          const label = describeTerminationReason(reason.label);
          reasonCounts.set(label, (reasonCounts.get(label) ?? 0) + reason.value);
        }
        if (totalDeals > classifiedTotal) {
          reasonCounts.set('Reason not recorded', (reasonCounts.get('Reason not recorded') ?? 0) + totalDeals - classifiedTotal);
        }
        const rows: ReportRow[] = totalDeals > 0 ? [
          { label: 'Terminated deals (total)', value: String(totalDeals) },
          { label: 'Lost referral fees (total)', value: formatCents(totalLost) },
          ...Array.from(reasonCounts, ([reason, count]) => ({
            label: `Termination reason: ${reason}`,
            value: `${count} deal${count === 1 ? '' : 's'}`
          })),
          ...deals.map((deal): ReportRow => {
            const referralUrl = deal.referralId
              ? `https://referrio.app/referrals/${encodeURIComponent(deal.referralId)}`
              : null;
            return {
              label: `Deal: ${deal.borrowerName?.trim() || 'Unnamed client'}`,
              value: describeTerminationReason(deal.reasonLabel),
              description: `Lost referral fee: ${formatCents(deal.lostReferralFeeCents)}`,
              ...(referralUrl ? { links: [
                { label: 'View deal', url: `${referralUrl}#deal-${encodeURIComponent(deal.id)}` },
                { label: 'View referral', url: referralUrl }
              ] } : {})
            };
          })
        ] : [];
        sections.push({
          id: 'termination',
          title: METRIC_LABEL_MAP.termination,
          rows,
          emptyMessage: 'No terminated deals in this period.'
        });
        break;
      }
      case 'overduePayments':
      case 'upcomingClosings':
        // Built from current deal records, independently of historical metric windows.
        break;
      default: {
        const _exhaustive: never = metric;
        void _exhaustive;
      }
    }
  }

  return sections;
}

function describeNetwork(network: NetworkFilter): string {
  switch (network) {
    case 'ALL': return 'All channels';
    case 'AHA_OOS': return 'AHA OOS';
    case 'AHA': return 'AHA';
    case 'AGIT': return 'AGIT';
    default: {
      const exhaustive: never = network;
      return exhaustive;
    }
  }
}

function renderHtml(args: {
  reportName: string;
  windowLabel: string;
  network: NetworkFilter;
  sections: ReportSection[];
}): string {
  const sectionsHtml = args.sections
    .map((section) => {
      const body = section.rows.length
        ? `<table role="presentation" style="border-collapse:collapse;margin:6px 0 14px;width:100%;"><tbody>${section.rows
            .map((row) => {
              const description = row.description
                ? `<div style="margin-top:4px;font-size:12px;line-height:18px;color:${EMAIL_COLORS.foregroundSubtle};">${escapeHtml(row.description)}</div>`
                : '';
              const links = row.links?.length
                ? `<div style="margin-top:6px;">${row.links.map((link) => `<a href="${escapeHtml(link.url)}" style="color:${EMAIL_COLORS.foreground};font-size:12px;font-weight:600;text-decoration:underline;">${escapeHtml(link.label)}</a>`).join(' &nbsp;·&nbsp; ')}</div>`
                : '';
              return `<tr><td style="vertical-align:top;padding:10px 14px 10px 0;border-bottom:1px solid ${EMAIL_COLORS.border};font-family:${EMAIL_FONT_STACK};font-size:14px;color:${EMAIL_COLORS.foregroundMuted};">${escapeHtml(row.label)}${description}${links}</td><td style="vertical-align:top;padding:10px 0;border-bottom:1px solid ${EMAIL_COLORS.border};font-family:${EMAIL_FONT_STACK};font-size:14px;font-weight:600;color:${EMAIL_COLORS.foreground};">${escapeHtml(row.value)}</td></tr>`;
            })
            .join('')}</tbody></table>`
        : `<p style="margin:6px 0 14px;font-family:${EMAIL_FONT_STACK};font-size:14px;color:${EMAIL_COLORS.foregroundSubtle};font-style:italic;">${escapeHtml(
            section.emptyMessage ?? 'No data available.'
          )}</p>`;
      return `<section><h3 style="margin:18px 0 4px;font-family:${EMAIL_FONT_STACK};font-size:16px;font-weight:600;color:${EMAIL_COLORS.foreground};">${escapeHtml(section.title)}</h3><p style="margin:0 0 8px;font-family:${EMAIL_FONT_STACK};font-size:12px;color:${EMAIL_COLORS.foregroundSubtle};">${escapeHtml(section.windowLabel ?? args.windowLabel)}</p>${body}</section>`;
    })
    .join('');

  return renderEmailHtml({
    assetOrigin: 'https://referrio.app',
    preheader: `${args.reportName} · ${args.windowLabel}`,
    heading: args.reportName,
    bodyHtml: `<p style="margin:0 0 16px 0;font-family:${EMAIL_FONT_STACK};font-size:13px;line-height:20px;color:${EMAIL_COLORS.foregroundMuted};">Timeframe: ${escapeHtml(args.windowLabel)} &nbsp;&middot;&nbsp; Network: ${escapeHtml(describeNetwork(args.network))}</p>${sectionsHtml}`,
  });
}

function renderText(args: {
  reportName: string;
  windowLabel: string;
  network: NetworkFilter;
  sections: ReportSection[];
}): string {
  const lines: string[] = [];
  lines.push(args.reportName);
  lines.push(`Timeframe: ${args.windowLabel} | Network: ${describeNetwork(args.network)}`);
  lines.push('');
  for (const section of args.sections) {
    lines.push(section.title);
    lines.push('-'.repeat(section.title.length));
    lines.push(section.windowLabel ?? args.windowLabel);
    if (section.rows.length === 0) {
      lines.push(section.emptyMessage ?? 'No data available.');
    } else {
      for (const row of section.rows) {
        lines.push(`${row.label}: ${row.value}`);
        if (row.description) lines.push(`  ${row.description}`);
        for (const link of row.links ?? []) lines.push(`  ${link.label}: ${link.url}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

function renderCsv(args: {
  reportName: string;
  windowLabel: string;
  network: NetworkFilter;
  sections: ReportSection[];
}): string {
  const escape = (value: string) => {
    // Names and addresses are untrusted spreadsheet cells, even when quoted.
    const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows: string[][] = [];
  rows.push(['Report', args.reportName]);
  rows.push(['Timeframe', args.windowLabel]);
  rows.push(['Network', describeNetwork(args.network)]);
  rows.push([]);
  for (const section of args.sections) {
    rows.push([section.title]);
    rows.push(['Timeframe', section.windowLabel ?? args.windowLabel]);
    if (section.rows.length === 0) {
      rows.push([section.emptyMessage ?? 'No data available.']);
    } else {
      rows.push(['Metric', 'Value', 'Details', 'Links']);
      for (const row of section.rows) {
        rows.push([row.label, row.value, row.description ?? '', (row.links ?? []).map((link) => `${link.label}: ${link.url}`).join(' | ')]);
      }
    }
    rows.push([]);
  }
  return rows.map((row) => row.map((cell) => escape(cell ?? '')).join(',')).join('\n');
}

export async function buildDashboardReport(
  input: BuildDashboardReportInput
): Promise<BuildDashboardReportResult> {
  const now = new Date();
  const range = resolveReportDateRange(input.reportTimeframe, input.customStartDate, input.customEndDate, now);
  const network = input.network ?? 'ALL';
  const metrics = Array.from(new Set(input.metrics));
  const groups = new Map<string, { input: BuildDashboardReportInput; range: ReportRange; windowLabel: string }>();

  for (const metric of metrics) {
    if (metric === 'overduePayments' || metric === 'upcomingClosings') continue;
    const settings = input.metricSettings?.[metric];
    const groupInput: BuildDashboardReportInput = {
      ...input,
      reportTimeframe: settings?.timeframe ?? input.reportTimeframe,
      customStartDate: settings ? settings.customStartDate : input.customStartDate,
      customEndDate: settings ? settings.customEndDate : input.customEndDate,
      metrics: [metric]
    };
    const groupRange = resolveReportDateRange(groupInput.reportTimeframe, groupInput.customStartDate, groupInput.customEndDate, now);
    const key = `${groupRange.start?.toISOString() ?? 'all'}:${groupRange.end?.toISOString() ?? 'all'}`;
    const existing = groups.get(key);
    if (existing) existing.input.metrics.push(metric);
    else groups.set(key, {
      input: groupInput,
      range: groupRange,
      windowLabel: describeReportWindow(groupInput.reportTimeframe, groupInput.customStartDate, groupInput.customEndDate, now)
    });
  }

  const dashboardCache = new Map<string, Promise<DashboardApiResponse>>();
  const loadDashboard = (groupInput: BuildDashboardReportInput, groupRange: ReportRange, selectedNetwork: NetworkFilter = network) => {
    const key = `${groupRange.start?.toISOString() ?? 'all'}:${groupRange.end?.toISOString() ?? 'all'}:${selectedNetwork}`;
    let pending = dashboardCache.get(key);
    if (!pending) {
      pending = fetchDashboardData({ ...groupInput, network: selectedNetwork }, groupRange);
      dashboardCache.set(key, pending);
    }
    return pending;
  };

  const groupSections = await Promise.all(Array.from(groups.values(), async (group) => {
    const groupMetrics = group.input.metrics;
    const needsDashboard = groupMetrics.some((metric) =>
      !['network', 'preApprovals', 'contracts'].includes(metric)
    );
    const emptyUnderContract: UnderContractCounts = {
      withAssignedAgent: 0,
      total: 0,
      attachedByDesignation: { ...EMPTY_ATTACHED_BY_DESIGNATION },
      byChannel: { ...EMPTY_ATTACHED_BY_DESIGNATION },
      participation: { ...EMPTY_CONTRACT_PARTICIPATION }
    };
    const [dashboard, networkBreakdown, mcTransfers, underContract, closeRateByChannel] = await Promise.all([
      needsDashboard ? loadDashboard(group.input, group.range) : Promise.resolve({}),
      groupMetrics.includes('network')
        ? buildNetworkBreakdown(group.range, network)
        : Promise.resolve({ AHA: 0, 'AHA OOS': 0, AGIT: 0, Unpaired: 0 }),
      groupMetrics.includes('preApprovals')
        ? buildMcTransfers(group.range, network)
        : Promise.resolve({ byMc: [], byChannel: { ...EMPTY_ATTACHED_BY_DESIGNATION }, total: 0 }),
      groupMetrics.some((metric) => metric === 'summary' || metric === 'contracts')
        ? countReferralsEnteredUnderContract(group.range, network)
        : Promise.resolve(emptyUnderContract),
      groupMetrics.includes('closeRate')
        ? Promise.all((network === 'ALL' ? ['AHA_OOS', 'AHA', 'AGIT'] as const : [network]).map(async (channel) => ({
            network: channel,
            summary: (await loadDashboard(group.input, group.range, channel)).main?.summary ?? {}
          })))
        : Promise.resolve([])
    ]);
    return buildSections({ metrics: groupMetrics, dashboard, closeRateByChannel, network: networkBreakdown, mcTransfers, underContract })
      .map((section) => ({ ...section, windowLabel: group.windowLabel }));
  }));

  const operational = await buildOperationalReportSections({
    metrics,
    network,
    upcomingClosingDays: input.upcomingClosingDays ?? 7,
    now
  });
  const sectionsById = new Map([...groupSections.flat(), ...operational].map((section) => [section.id, section]));
  const sections = metrics.flatMap((metric) => {
    const section = sectionsById.get(metric);
    return section ? [section] : [];
  });
  const windows = new Set(sections.map((section) => section.windowLabel));
  const windowLabel = windows.size === 1
    ? sections[0]?.windowLabel ?? describeReportWindow(input.reportTimeframe, input.customStartDate, input.customEndDate, now)
    : 'Custom section dates';
  const renderInput = { reportName: input.reportName, windowLabel, network, sections };

  return {
    reportName: input.reportName,
    windowLabel,
    range,
    sections,
    html: renderHtml(renderInput),
    text: renderText(renderInput),
    csv: renderCsv(renderInput)
  };
}
