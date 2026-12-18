import { Session } from 'next-auth';
import { connectMongo } from '@/lib/mongoose';
import { Referral, ReferralDocument } from '@/models/referral';
import { LenderMC } from '@/models/lender';
import { canUseMockFubFixture } from '@/lib/server/fixture-safety';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { AdminTask, getEffectiveDueDate, type AdminTaskLean } from '@/models/admin-task';
import { differenceInDays } from 'date-fns';
import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';
import { Types, type PipelineStage } from 'mongoose';

const SLA_TIME_ZONE = 'America/Denver';
import { getCurrentSession } from '@/lib/auth';
import { ACTIVE_REFERRAL_STATUS_VALUES, REFERRAL_TIMELINE_VALUES, normalizeReferralStatus } from '@/constants/referrals';
import { User } from '@/models/user';
import { DEAL_STATUS_LABELS } from '@/constants/deals';
import { Zip } from '@/models/zip';
import { buildDealStatusMap } from '@/lib/server/referral-deal-status';
import { mapDealStatusToReferralStatus } from '@/lib/server/referral-deal-status-mapper';
import { computeCohortCloseRate } from '@/lib/server/dashboard-math';
import { getReferralTimeframeAnchor } from '@/lib/server/dashboard/timeframe';
import { type DealStatus } from '@/constants/deals';
import { resolveAgentSideForReferral, pickPrimarySideForReferral } from '@/lib/server/referral-sides';
import { referralSurveyCoverage } from '@/lib/server/referral-survey-coverage';
import { parseSurveyStatus } from '@/lib/survey-status';
import { mergeClosedStatusQuery } from '@/lib/server/merge-closed-status-query';
import { displayLoanFileNumber } from '@/utils/loan-file-number';
import { resolveNeedsUpdate } from '@/utils/sla-insights';
import { parseNetworkList, type NetworkOption } from '@/utils/network-filter';
import {
  isNoteVisibleTo,
  resolveLastActivity,
  type ReferralClosingDeal,
  type ReferralCounterparty,
  type ReferralLastActivity,
  type ReferralLatestDeal
} from '@/lib/referral-activity';
import {
  FUNNEL_STAGE_ORDER,
  isFunnelStage,
  stagesAtOrAbove,
  type FunnelStageName
} from '@/lib/server/conversion-funnel';

export { mergeClosedStatusQuery };

interface GetReferralsParams extends FilterQueryParams {
  page?: number;
  pageSize?: number;
  fetchAll?: boolean;
  sortBy?: string | null;
  sortDirection?: 'asc' | 'desc' | null;
}

interface PopulatedAgent {
  _id: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
  ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null;
}

interface PopulatedLender {
  _id: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
}

interface PopulatedReferral
  extends Omit<ReferralDocument, 'assignedAgent' | 'lender' | 'buySideAgent' | 'sellSideAgent'> {
  assignedAgent?: PopulatedAgent;
  buySideAgent?: PopulatedAgent;
  sellSideAgent?: PopulatedAgent;
  lender?: PopulatedLender;
  updatedAt?: Date;
}

interface ReferralListItem {
  _id: string;
  createdAt: string;
  updatedAt?: string | null;
  borrowerName: string;
  borrowerEmail: string;
  borrowerPhone: string;
  endorser?: string;
  clientType: 'Seller' | 'Buyer' | 'Both';
  dealSide?: 'buy' | 'sell' | null;
  lookingInZip: string;
  lookingInZips?: string[];
  borrowerCurrentAddress?: string;
  propertyAddress?: string;
  stageOnTransfer?: string;
  initialNotes?: string;
  loanFileNumber: string;
  loanType?: string;
  status: string;
  statusLastUpdated?: string | null;
  daysInStatus?: number;
  assignedAgentName?: string;
  buySideAgentName?: string;
  sellSideAgentName?: string;
  assignedAgentEmail?: string;
  assignedAgentPhone?: string;
  lenderName?: string;
  lenderEmail?: string;
  lenderPhone?: string;
  referralFeeDueCents?: number;
  preApprovalAmountCents?: number;
  dealStatus?: string | null;
  dealStatusLabel?: string | null;
  origin?: 'agent' | 'mc' | 'admin';
  timeline?: 'asap' | '1-3_months' | '3-6_months' | '6-12_months' | '12+_months' | 'not_specified';
  ahaBucket?: 'AHA' | 'AHA_OOS' | null;
  hasAhaOosAgentAttached?: boolean;
  hasAhaDesignatedAgentAttached?: boolean;
  hasAhaAgentAttached?: boolean;
  urgentTaskCount?: number;
  autoUpdateRemindersEnabled?: boolean;
  buyStatus?: string | null;
  sellStatus?: string | null;
  viewerAssignedSide?: 'buy' | 'sell' | null;
  hasAnyPayments?: boolean;
  hasAnyUsedAfcTrue?: boolean;
  needsUpdate?: boolean;
  statusChangedAt?: string | null;
  referredAt?: string | null;
  lastActivity?: ReferralLastActivity | null;
  latestDeal?: ReferralLatestDeal | null;
  closingDeal?: ReferralClosingDeal;
  counterparty?: ReferralCounterparty | null;
}

/**
 * Maps client-side sort keys to MongoDB sort objects
 */
function getSortObject(sortBy: string | null | undefined, sortDirection: 'asc' | 'desc' | null | undefined): Record<string, 1 | -1> {
  const direction: 1 | -1 = sortDirection === 'asc' ? 1 : -1;
  const defaultSort: Record<string, 1 | -1> = { createdAt: -1 };
  
  if (!sortBy) {
    return defaultSort;
  }

  // Map client sort keys to MongoDB field paths
  const sortMap: Record<string, Record<string, 1 | -1>> = {
    borrowerName: { 'borrower.name': direction },
    createdAt: { createdAt: direction },
    updatedAt: { updatedAt: direction },
    status: { status: direction },
    assignedAgentName: { 'assignedAgent.name': direction },
    lenderName: { 'lender.name': direction },
    loanFileNumber: { loanFileNumber: direction },
    timeline: { timeline: direction, createdAt: direction }, // Secondary sort by createdAt for consistency
  };

  return sortMap[sortBy] || defaultSort;
}

const buildPaymentMatchFromQuery = (query: Record<string, unknown>) => {
  const paymentMatch: Record<string, unknown> = {};
  Object.entries(query).forEach(([key, value]) => {
    if (key === '$or' && Array.isArray(value)) {
      paymentMatch.$or = value.map((clause) => {
        const scoped = Object.entries(clause).map(([innerKey, innerValue]) => [
          `referral.${innerKey}`,
          innerValue,
        ]);
        return Object.fromEntries(scoped);
      });
      return;
    }
    if (key === '$and' && Array.isArray(value)) {
      paymentMatch.$and = value.map((clause) => {
        if (clause && typeof clause === 'object' && '$or' in (clause as Record<string, unknown>)) {
          const innerOr = (clause as any).$or as Record<string, unknown>[];
          return {
            $or: innerOr.map((innerClause) => {
              const scoped = Object.entries(innerClause).map(([innerKey, innerValue]) => [
                `referral.${innerKey}`,
                innerValue,
              ]);
              return Object.fromEntries(scoped);
            })
          };
        }
        const scoped = Object.entries(clause as Record<string, unknown>).map(([innerKey, innerValue]) => [
          `referral.${innerKey}`,
          innerValue,
        ]);
        return Object.fromEntries(scoped);
      });
      return;
    }
    paymentMatch[`referral.${key}`] = value;
  });
  return paymentMatch;
};


interface FilterQueryParams {
  session: Session | null;
  status?: string | null;
  mc?: string | null;
  agent?: string | null;
  zip?: string | null;
  search?: string | null;
  ahaBucket?: string | null;
  agentReferrals?: 'yes' | 'no' | null;
  maxStageReached?: string | null;
  surveyStatus?: string | null;
  timeline?: string | null;
}

async function buildReferralFilterQuery(
  params: FilterQueryParams
): Promise<{ query: Record<string, unknown>; empty: boolean }> {
  const { session, status, mc, agent, zip, search, ahaBucket, agentReferrals, maxStageReached } =
    params;

  const query: Record<string, unknown> = { deletedAt: null };
  const appendOrConditions = (conditions: Record<string, unknown>[]) => {
    if (query.$or) {
      query.$and = [...(Array.isArray(query.$and) ? (query.$and as unknown[]) : []), { $or: query.$or }, { $or: conditions }];
      delete query.$or;
    } else {
      query.$or = conditions;
    }
  };

  if (status) {
    const statuses = status.split(',').map((s) => s.trim()).filter(Boolean);
    query.status = statuses.length === 1 ? statuses[0] : { $in: statuses };
  }

  if (params.timeline && REFERRAL_TIMELINE_VALUES.some((value) => value === params.timeline)) {
    query.timeline = params.timeline === 'not_specified' ? { $in: ['not_specified', null] } : params.timeline;
  }

  if (maxStageReached) {
    const trimmed = maxStageReached.trim();
    const stage: FunnelStageName | null = isFunnelStage(trimmed) ? trimmed : null;
    if (stage) {
      const stagesAtOrAboveTarget = stagesAtOrAbove(stage);
      const statusCandidates: string[] = [...stagesAtOrAboveTarget];
      if (stagesAtOrAboveTarget.includes('Active Lead')) {
        statusCandidates.push('Showing Homes');
      }
      const conditions: Record<string, unknown>[] = [
        { status: { $in: statusCandidates } },
        {
          audit: {
            $elemMatch: {
              field: 'status',
              newValue: { $in: statusCandidates }
            }
          }
        }
      ];
      const stageIdx = FUNNEL_STAGE_ORDER.indexOf(stage);
      if (stageIdx <= FUNNEL_STAGE_ORDER.indexOf('Paired')) {
        conditions.push({ 'sla.lastPairedAt': { $type: 'date' } });
      }
      if (stageIdx <= FUNNEL_STAGE_ORDER.indexOf('Under Contract')) {
        conditions.push({ 'sla.lastUnderContractAt': { $type: 'date' } });
      }
      if (stageIdx <= FUNNEL_STAGE_ORDER.indexOf('Closed')) {
        conditions.push({ 'sla.lastClosedAt': { $type: 'date' } });
        conditions.push({ 'sla.lastPaidAt': { $type: 'date' } });
        const closedDealIds = await Payment.distinct('referralId', {
          status: { $in: ['closed', 'payment_sent', 'paid'] },
          agentAttribution: { $ne: 'OUTSIDE_AGENT' },
          usedAssignedAgent: { $ne: false }
        });
        if (Array.isArray(closedDealIds) && closedDealIds.length > 0) {
          conditions.push({ _id: { $in: closedDealIds } });
        }
      }
      appendOrConditions(conditions);
    }
  }

  if (zip) {
    const trimmedZip = zip.trim();
    if (trimmedZip) {
      const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const zipRegex = new RegExp(`^${escapeRegExp(trimmedZip)}`, 'i');
      const zipDocs = await Zip.find({ code: zipRegex }).select('code').limit(100).lean();
      const zipCandidates = new Set<string>();

      zipDocs.forEach((entry) => {
        if (entry.code) {
          zipCandidates.add(entry.code);
        }
      });

      const normalizedZip = trimmedZip.replace(/\D/g, '').slice(0, 5);
      if (normalizedZip) {
        zipCandidates.add(normalizedZip);
      }

      const zipList = Array.from(zipCandidates).filter(Boolean);
      appendOrConditions([
        { lookingInZip: { $in: zipList } },
        { lookingInZips: { $in: zipList } },
        { propertyPostalCode: zipRegex },
      ]);
    }
  }

  const selectedNetworks = new Set(parseNetworkList(ahaBucket));
  if (selectedNetworks.size > 0) {
    // Mailbox routing takes precedence for imports. Manual referrals follow their designated agent.
    const designatedAgents = await Agent.find({
      ahaDesignation: { $in: ['AHA', 'AHA_OOS', 'AGIT'] }
    })
      .select('_id ahaDesignation')
      .lean<{ _id: Types.ObjectId; ahaDesignation?: NetworkOption | null }[]>();

    const matchingAgentIds = designatedAgents
      .filter((agent) => agent.ahaDesignation != null && selectedNetworks.has(agent.ahaDesignation))
      .map((agent) => agent._id);
    const allDesignatedAgentIds = designatedAgents.map((agent) => agent._id);

    const orConditions: Record<string, unknown>[] = [];

    if (matchingAgentIds.length > 0) {
      orConditions.push(
        { assignedAgent: { $in: matchingAgentIds } },
        { buySideAgent: { $in: matchingAgentIds } },
        { sellSideAgent: { $in: matchingAgentIds } }
      );
    }

    const noDesignatedAgent = {
      assignedAgent: { $nin: allDesignatedAgentIds },
      buySideAgent: { $nin: allDesignatedAgentIds },
      sellSideAgent: { $nin: allDesignatedAgentIds }
    };
    if (selectedNetworks.has('AHA_OOS')) {
      orConditions.push({ ahaBucket: 'AHA_OOS', ...noDesignatedAgent });
    }
    if (selectedNetworks.has('AHA')) {
      orConditions.push(
        { ahaBucket: 'AHA', ...noDesignatedAgent },
        { org: 'AHA', ahaBucket: { $ne: 'AHA_OOS' }, ...noDesignatedAgent }
      );
    }

    const intakeRoutes = [...selectedNetworks].filter(network => network === 'AHA' || network === 'AHA_OOS');
    const validRoutes = ['AHA', 'AHA_OOS'];
    const mailboxHints = intakeRoutes.map(network => network === 'AHA' ? 'aha' : 'ahaoos');
    const selectedConditions: Record<string, unknown>[] = [
      { 'inboundEmail.channel': { $in: intakeRoutes } },
      { 'inboundEmail.channel': { $nin: validRoutes }, 'inboundEmail.routeHint': { $in: mailboxHints } },
      { 'inboundEmail.channel': { $nin: validRoutes }, 'inboundEmail.routeHint': { $nin: ['aha', 'ahaoos'] },
        'inboundEmail.messageId': { $type: 'string' }, ahaBucket: { $in: intakeRoutes } },
    ];
    for (const condition of orConditions) {
      const legacyBucket = 'ahaBucket' in condition || 'org' in condition;
      selectedConditions.push({ ...condition, inboundEmail: null, ...(legacyBucket ? { origin: null } : {}) });
    }
    appendOrConditions(selectedConditions);
  }

  const searchTerm = search?.trim();
  if (searchTerm) {
    const normalizedDigits = searchTerm.replace(/\D/g, '');
    const isLikelyPhoneNumber = normalizedDigits.length >= 7 && normalizedDigits.length <= 15;
    const isLikelyEmail = searchTerm.includes('@');

    const escapedSearch = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchConditions: Record<string, unknown>[] = [];

    searchConditions.push({ 'borrower.name': new RegExp(escapedSearch, 'i') });

    if (isLikelyEmail) {
      searchConditions.push({ 'borrower.email': new RegExp(`^${escapedSearch}`, 'i') });
    } else {
      searchConditions.push({ 'borrower.email': new RegExp(escapedSearch, 'i') });
    }

    searchConditions.push({ loanFileNumber: new RegExp(`^${escapedSearch}`, 'i') });

    if (isLikelyPhoneNumber && normalizedDigits) {
      const escapedDigits = normalizedDigits.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      searchConditions.push({ 'borrower.phone': new RegExp(`^${escapedDigits}`) });
      searchConditions.push({ 'borrower.phone': new RegExp(escapedSearch, 'i') });
    } else {
      searchConditions.push({ 'borrower.phone': new RegExp(escapedSearch, 'i') });
      if (normalizedDigits && normalizedDigits.length >= 7) {
        const escapedDigits = normalizedDigits.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        searchConditions.push({ 'borrower.phone': new RegExp(`^${escapedDigits}`) });
      }
    }

    appendOrConditions(searchConditions);
  }

  if (session?.user?.role === 'admin') {
    if (agentReferrals === 'yes') {
      query.origin = 'agent';
    } else if (agentReferrals === 'no') {
      query.origin = { $ne: 'agent' };
    }
  }

  if (session?.user?.role === 'mc') {
    const lender = await LenderMC.findOne({ userId: session.user.id }).select('_id');
    if (!lender) {
      return { query, empty: true };
    }
    query.lender = lender._id;
  }

  if (session?.user?.role === 'agent') {
    const agentDoc = await Agent.findOne({ userId: session.user.id }).select('_id');
    if (!agentDoc) {
      return { query, empty: true };
    }
    appendOrConditions([
      { assignedAgent: agentDoc._id },
      { buySideAgent: agentDoc._id },
      { sellSideAgent: agentDoc._id },
    ]);
  }

  if (mc) {
    if (Types.ObjectId.isValid(mc)) {
      query.lender = new Types.ObjectId(mc);
    } else {
      const lender = await LenderMC.findOne({
        $or: [{ name: new RegExp(mc, 'i') }, { email: new RegExp(mc, 'i') }]
      });
      if (lender) {
        query.lender = lender._id;
      }
    }
  }

  if (agent) {
    if (Types.ObjectId.isValid(agent)) {
      appendOrConditions([
        { assignedAgent: new Types.ObjectId(agent) },
        { buySideAgent: new Types.ObjectId(agent) },
        { sellSideAgent: new Types.ObjectId(agent) },
      ]);
    } else {
      const agentDoc = await Agent.findOne({
        $or: [{ name: new RegExp(agent, 'i') }, { email: new RegExp(agent, 'i') }]
      });
      if (agentDoc) {
        appendOrConditions([
          { assignedAgent: agentDoc._id },
          { buySideAgent: agentDoc._id },
          { sellSideAgent: agentDoc._id },
        ]);
      }
    }
  }

  return { query, empty: false };
}

// List pagination and previous/next navigation must operate on the same referral IDs.
async function resolveReferralListFilters(query: Record<string, unknown>, params: FilterQueryParams) {
  const { status } = params;
  const statusFilters = status
    ? status.split(',').map((value) => value.trim()).filter(Boolean)
    : [];
  const includesClosedStatus = statusFilters.includes('Closed');

  let closedDealPaymentMatch = buildPaymentMatchFromQuery(query);
  let referralQueryFilter: Record<string, unknown> = query;

  if (includesClosedStatus) {
    const statusFilterValue = query.status;
    const baseQueryForClosedDeals: Record<string, unknown> = { ...query };
    delete baseQueryForClosedDeals.status;
    closedDealPaymentMatch = buildPaymentMatchFromQuery(baseQueryForClosedDeals);

    const closedDealIdAggregation = await Payment.aggregate([
      {
        $lookup: {
          from: 'referrals',
          localField: 'referralId',
          foreignField: '_id',
          as: 'referral'
        }
      },
      { $unwind: '$referral' },
      {
        $match: {
          ...closedDealPaymentMatch,
          status: { $in: ['closed', 'payment_sent', 'paid'] },
          agentAttribution: { $ne: 'OUTSIDE_AGENT' },
          usedAssignedAgent: { $ne: false }
        }
      },
      { $group: { _id: '$referralId' } }
    ]);

    const closedDealReferralIds = closedDealIdAggregation.map((entry) => entry._id);
    if (closedDealReferralIds.length > 0) {
      referralQueryFilter = mergeClosedStatusQuery(
        baseQueryForClosedDeals,
        statusFilterValue,
        closedDealReferralIds
      );
    }
  }

  const activeQuery: Record<string, unknown> = { ...query };

  if (!('status' in activeQuery)) {
    activeQuery.status = { $in: ACTIVE_REFERRAL_STATUS_VALUES };
  }

  const surveyStatus = params.session?.user?.role === 'admin' ? parseSurveyStatus(params.surveyStatus) : null;
  const survey = surveyStatus ? await referralSurveyCoverage(referralQueryFilter, surveyStatus) : null;
  if (survey) {
    const idFilter = { $in: survey.referralIds };
    referralQueryFilter = { ...referralQueryFilter, _id: idFilter };
    closedDealPaymentMatch['referral._id'] = idFilter;
    activeQuery._id = idFilter;
  }

  return { referralQueryFilter, closedDealPaymentMatch, activeQuery, surveyCoverage: survey?.coverage };
}

function sortByReceivedDate({ session, sortBy }: GetReferralsParams) {
  const role = session?.user?.role;
  return (role === 'admin' || role === 'manager') && (!sortBy || sortBy === 'referredAt' || sortBy === 'createdAt');
}

// Sort only IDs and dates before paging. The detail view uses the same order for Prev/Next.
function receivedReferralIds(
  filter: Record<string, unknown>,
  sortDirection: GetReferralsParams['sortDirection'],
  pagination?: { skip: number; limit: number }
) {
  const direction = sortDirection === 'asc' ? 1 : -1;
  const pipeline: PipelineStage[] = [
    { $match: filter },
    { $project: { received: { $min: ['$createdAt', { $ifNull: ['$referralDate', '$createdAt'] }] } } },
    { $sort: { received: direction, _id: direction } },
  ];
  if (pagination) pipeline.push({ $skip: pagination.skip }, { $limit: pagination.limit });
  return Referral.aggregate<{ _id: Types.ObjectId }>([...pipeline, { $project: { _id: 1 } }]);
}

export async function getReferrals(params: GetReferralsParams) {
  const { session, page = 1, pageSize, fetchAll = false, sortBy, sortDirection } = params;
  await connectMongo();

  const validPageSizes = [20, 25, 50, 100];
  const effectivePageSize = pageSize && validPageSizes.includes(pageSize) ? pageSize : 25;
  const shouldPaginate = !fetchAll;
  const effectivePage = shouldPaginate ? page : 1;

  const { query, empty } = await buildReferralFilterQuery(params);

  if (empty) {
    return {
      items: [],
      total: 0,
      page: effectivePage,
      pageSize: shouldPaginate ? effectivePageSize : 0,
    };
  }

  const { referralQueryFilter, closedDealPaymentMatch, activeQuery, surveyCoverage } =
    await resolveReferralListFilters(query, params);

  let viewerAgentId: string | null = null;
  if (session?.user?.role === 'agent') {
    const viewerAgent = await Agent.findOne({ userId: session.user.id }).select('_id').lean<{ _id: Types.ObjectId } | null>();
    viewerAgentId = viewerAgent?._id ? viewerAgent._id.toString() : null;
  }

  const loadRows = async () => {
    const pagination = shouldPaginate ? { skip: (page - 1) * effectivePageSize, limit: effectivePageSize } : undefined;
    const ordered = sortByReceivedDate(params)
      ? await receivedReferralIds(referralQueryFilter, sortDirection, pagination)
      : null;
    const referralQuery = Referral.find(ordered ? { _id: { $in: ordered.map(row => row._id) } } : referralQueryFilter)
      .populate<{ assignedAgent: PopulatedAgent }>('assignedAgent', 'name email phone ahaDesignation')
      .populate<{ buySideAgent: PopulatedAgent }>('buySideAgent', 'name email phone ahaDesignation')
      .populate<{ sellSideAgent: PopulatedAgent }>('sellSideAgent', 'name email phone ahaDesignation')
      .populate<{ lender: PopulatedLender }>('lender', 'name email phone');
    if (!ordered) {
      referralQuery.sort(getSortObject(sortBy, sortDirection));
      if (pagination) referralQuery.skip(pagination.skip).limit(pagination.limit);
      return referralQuery.lean<PopulatedReferral[]>();
    }
    const rows = await referralQuery.lean<PopulatedReferral[]>();
    const byId = new Map(rows.map(row => [String(row._id), row]));
    return ordered.flatMap(row => byId.get(String(row._id)) ?? []);
  };

  const [items, total, closedDealAggregation, activeReferrals] = await Promise.all([
    loadRows(),
    Referral.countDocuments(referralQueryFilter),
    Payment.aggregate([
      {
        $lookup: {
          from: 'referrals',
          localField: 'referralId',
          foreignField: '_id',
          as: 'referral'
        }
      },
      { $unwind: '$referral' },
      {
        $match: {
          ...closedDealPaymentMatch,
          status: { $in: ['closed', 'payment_sent', 'paid'] },
          agentAttribution: { $ne: 'OUTSIDE_AGENT' },
          usedAssignedAgent: { $ne: false }
        }
      },
      { $group: { _id: '$referralId' } },
      { $group: { _id: null, count: { $sum: 1 } } }
    ]),
    Referral.countDocuments(activeQuery)
  ]);

  const closedDeals = closedDealAggregation[0]?.count ?? 0;
  const closeRate = computeCohortCloseRate(closedDeals, total);

  const referralIds = items.map((item) => item._id);
  const resolveAgent = (item: PopulatedReferral) => {
    const buyAgent = item.buySideAgent ?? null;
    const sellAgent = item.sellSideAgent ?? null;
    const hasBuyAgent = Boolean(buyAgent);
    const hasSellAgent = Boolean(sellAgent);
    const preferredSide: 'buy' | 'sell' = (() => {
      if (item.dealSide === 'sell') {
        return 'sell';
      }
      if (item.dealSide === 'buy') {
        if (hasBuyAgent || !hasSellAgent) {
          return 'buy';
        }
        return 'sell';
      }
      if (item.clientType === 'Seller') {
        return 'sell';
      }
      if (item.clientType === 'Buyer') {
        return 'buy';
      }
      if (!hasBuyAgent && hasSellAgent) {
        return 'sell';
      }
      return 'buy';
    })();

    if (preferredSide === 'sell') {
      return sellAgent ?? buyAgent ?? item.assignedAgent ?? null;
    }
    return buyAgent ?? sellAgent ?? item.assignedAgent ?? null;
  };
  const paymentDocs = await Payment.find({ referralId: { $in: referralIds } })
    .sort({ createdAt: -1 })
    .select('referralId status side agentId usedAfc usedAssignedAgent agentAttribution closingDate createdAt')
    .lean<
      {
        referralId: Types.ObjectId;
        agentId?: Types.ObjectId | null;
        status?: string | null;
        side?: 'buy' | 'sell' | null;
        usedAfc?: boolean | null;
        usedAssignedAgent?: boolean | null;
        agentAttribution?: string | null;
        closingDate?: Date | null;
        createdAt?: Date | null;
      }[]
    >();
  const paymentSummaryByReferralId = new Map<
    string,
    {
      hasAnyPayments: boolean;
      hasAnyUsedAfcTrue: boolean;
    }
  >();

  paymentDocs.forEach((payment) => {
    if (payment.side !== 'buy') {
      return;
    }

    const referralId = payment.referralId.toString();
    const existingSummary = paymentSummaryByReferralId.get(referralId) ?? {
      hasAnyPayments: false,
      hasAnyUsedAfcTrue: false
    };

    existingSummary.hasAnyPayments = true;
    if (payment.usedAfc === true) {
      existingSummary.hasAnyUsedAfcTrue = true;
    }

    paymentSummaryByReferralId.set(referralId, existingSummary);
  });

  // Payments arrive sorted newest-first, so the first entry per referral wins.
  const latestDealByReferralId = new Map<string, ReferralLatestDeal>();
  const agentDealsBySide = new Map<string, ReferralClosingDeal>();

  paymentDocs.forEach((payment) => {
    const referralId = payment.referralId.toString();
    // Match the payment selected by the agent's status update, even when the
    // newest payment on the referral belongs to a different side or agent.
    if (
      viewerAgentId && payment.agentId?.toString() === viewerAgentId && payment.side &&
      payment.usedAssignedAgent === true && payment.agentAttribution !== 'OUTSIDE_AGENT'
    ) {
      const key = `${referralId}:${payment.side}`;
      if (!agentDealsBySide.has(key)) {
        agentDealsBySide.set(key, {
          closingDate: payment.closingDate ? new Date(payment.closingDate).toISOString() : null,
          usedAfc: payment.side === 'buy' ? payment.usedAfc : undefined,
        });
      }
    }
    if (latestDealByReferralId.has(referralId) || !payment.status) {
      return;
    }

    latestDealByReferralId.set(referralId, {
      status: payment.status,
      stageLabel: DEAL_STATUS_LABELS[payment.status as keyof typeof DEAL_STATUS_LABELS] ?? null,
      closingDate: payment.closingDate ? new Date(payment.closingDate).toISOString() : null
    });
  });

  const dealStatusMap = buildDealStatusMap(paymentDocs);

  const todayStr = formatInTimeZone(new Date(), SLA_TIME_ZONE, 'yyyy-MM-dd');
  const [y, m, d] = todayStr.split('-').map(Number);
  const endOfTodayDenver = zonedTimeToUtc(
    new Date(y, m - 1, d, 23, 59, 59, 999),
    SLA_TIME_ZONE
  );

  const openTasks = await AdminTask.find({
    referralId: { $in: referralIds },
    status: 'open',
  })
    .select('referralId dueAt dueAtOverride snoozedUntil')
    .lean<AdminTaskLean[]>();

  const urgentTaskCountMap = new Map<string, number>();
  for (const task of openTasks) {
    const effectiveDue = getEffectiveDueDate(task);
    if (effectiveDue && effectiveDue <= endOfTodayDenver) {
      const key = task.referralId.toString();
      urgentTaskCountMap.set(key, (urgentTaskCountMap.get(key) ?? 0) + 1);
    }
  }

  return {
    items: items.map((item: PopulatedReferral) => {
      const agent = resolveAgent(item);
      const dealRecord = dealStatusMap.get(item._id.toString());
      const dealStatus = dealRecord?.primary ?? dealRecord?.fallback ?? null;
      const normalizedStatus = normalizeReferralStatus(item.status) ?? item.status;
      const hideTerminatedDealPresentationForAgent =
        session?.user?.role === 'agent' &&
        dealStatus === 'terminated' &&
        normalizedStatus !== 'Terminated';
      const dealStatusLabel = hideTerminatedDealPresentationForAgent
        ? null
        : dealStatus
        ? DEAL_STATUS_LABELS[dealStatus as keyof typeof DEAL_STATUS_LABELS] ?? null
        : null;
      const effectiveStatus = dealStatus
        ? hideTerminatedDealPresentationForAgent
          ? normalizedStatus
          : mapDealStatusToReferralStatus(dealStatus as DealStatus)
        : normalizedStatus;

      const viewerAssignedSide = viewerAgentId
        ? resolveAgentSideForReferral(
            {
              buySideAgent: item.buySideAgent?._id?.toString?.() ?? null,
              sellSideAgent: item.sellSideAgent?._id?.toString?.() ?? null,
              assignedAgent: item.assignedAgent?._id?.toString?.() ?? null,
              dealSide: item.dealSide ?? null,
              clientType: item.clientType,
            },
            viewerAgentId
          ) ?? pickPrimarySideForReferral({
            buySideAgent: item.buySideAgent?._id?.toString?.() ?? null,
            sellSideAgent: item.sellSideAgent?._id?.toString?.() ?? null,
            assignedAgent: item.assignedAgent?._id?.toString?.() ?? null,
            dealSide: item.dealSide ?? null,
            clientType: item.clientType,
          })
        : null;

      // Compute hasAhaOosAgentAttached: check if any attached agent has ahaDesignation === 'AHA_OOS'
      const hasAhaOosAgentAttached = Boolean(
        item.assignedAgent?.ahaDesignation === 'AHA_OOS' ||
        item.buySideAgent?.ahaDesignation === 'AHA_OOS' ||
        item.sellSideAgent?.ahaDesignation === 'AHA_OOS'
      );

      // Compute hasAhaDesignatedAgentAttached: check if any attached agent has ahaDesignation in ['AHA', 'AHA_OOS', 'AGIT']
      const hasAhaDesignatedAgentAttached = Boolean(
        (item.assignedAgent?.ahaDesignation === 'AHA' || item.assignedAgent?.ahaDesignation === 'AHA_OOS' || item.assignedAgent?.ahaDesignation === 'AGIT') ||
        (item.buySideAgent?.ahaDesignation === 'AHA' || item.buySideAgent?.ahaDesignation === 'AHA_OOS' || item.buySideAgent?.ahaDesignation === 'AGIT') ||
        (item.sellSideAgent?.ahaDesignation === 'AHA' || item.sellSideAgent?.ahaDesignation === 'AHA_OOS' || item.sellSideAgent?.ahaDesignation === 'AGIT')
      );

      // Compute hasAhaAgentAttached: check if any attached agent has ahaDesignation === 'AHA' (not OOS, not AGIT)
      const hasAhaAgentAttached = Boolean(
        item.assignedAgent?.ahaDesignation === 'AHA' ||
        item.buySideAgent?.ahaDesignation === 'AHA' ||
        item.sellSideAgent?.ahaDesignation === 'AHA'
      );

      const paymentSummary = paymentSummaryByReferralId.get(item._id.toString()) ?? {
        hasAnyPayments: false,
        hasAnyUsedAfcTrue: false
      };

      const lastActivity = resolveLastActivity(item.notes as any[], session?.user?.role);
      const { needsUpdate, daysInStatus } = resolveNeedsUpdate({
        status: effectiveStatus,
        statusChangedAt: item.statusLastUpdated ?? null,
        createdAt: item.createdAt,
        referralDate: item.referralDate ?? null,
        lastNoteAt: lastActivity?.at ?? null,
        lastAutoReminderSentAt: item.lastAutoReminderSentAt ?? null,
        lastManualReminderSentAt: item.lastManualReminderSentAt ?? null,
        lastUpdateRequestResponseNotifiedAt: item.lastUpdateRequestResponseNotifiedAt ?? null
      });

      const referredAt = (getReferralTimeframeAnchor(item) ?? item.createdAt).toISOString();

      return {
        _id: item._id.toString(),
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt ? item.updatedAt.toISOString() : null,
        borrowerName: item.borrower.name,
        borrowerEmail: item.borrower.email,
        borrowerPhone: item.borrower.phone,
        endorser: item.endorser,
        clientType: item.clientType,
        lookingInZip: item.lookingInZip ?? '',
        lookingInZips: Array.isArray(item.lookingInZips)
          ? item.lookingInZips
          : item.lookingInZip
          ? [item.lookingInZip]
          : [],
        borrowerCurrentAddress: item.borrowerCurrentAddress,
        propertyAddress: item.propertyAddress,
        stageOnTransfer: item.stageOnTransfer,
        initialNotes: item.initialNotes,
        loanFileNumber: displayLoanFileNumber(item.loanFileNumber),
        loanType: typeof item.loanType === 'string' ? item.loanType : undefined,
        status: effectiveStatus,
        statusLastUpdated: item.statusLastUpdated ? item.statusLastUpdated.toISOString() : null,
        statusChangedAt: item.statusLastUpdated ? item.statusLastUpdated.toISOString() : null,
        daysInStatus,
        assignedAgentName: agent?.name,
        buySideAgentName: item.buySideAgent?.name,
        sellSideAgentName: item.sellSideAgent?.name,
        assignedAgentEmail: agent?.email,
        assignedAgentPhone: agent?.phone,
        lenderName: item.lender?.name,
        lenderEmail: item.lender?.email,
        lenderPhone: item.lender?.phone,
        referralFeeDueCents: item.referralFeeDueCents,
        preApprovalAmountCents: item.preApprovalAmountCents,
        dealSide: item.dealSide === 'sell' ? 'sell' : 'buy',
        dealStatus,
        dealStatusLabel,
        origin:
          item.origin === 'agent' || item.origin === 'mc' || item.origin === 'admin'
            ? item.origin
            : undefined,
        timeline: item.timeline,
        ahaBucket: item.ahaBucket ?? null,
        hasAhaOosAgentAttached,
        hasAhaDesignatedAgentAttached,
        hasAhaAgentAttached,
        urgentTaskCount: urgentTaskCountMap.get(item._id.toString()) ?? 0,
        autoUpdateRemindersEnabled: item.autoUpdateRemindersEnabled ?? false,
        buyStatus: item.buyStatus ?? 'New Lead',
        sellStatus: item.sellStatus ?? 'New Lead',
        viewerAssignedSide,
        hasAnyPayments: paymentSummary.hasAnyPayments,
        hasAnyUsedAfcTrue: paymentSummary.hasAnyUsedAfcTrue,
        needsUpdate,
        referredAt,
        lastActivity,
        latestDeal: hideTerminatedDealPresentationForAgent
          ? null
          : latestDealByReferralId.get(item._id.toString()) ?? null,
        closingDeal: viewerAssignedSide && !hideTerminatedDealPresentationForAgent
          ? agentDealsBySide.get(`${item._id}:${viewerAssignedSide}`)
          : undefined,
        counterparty: item.lender
          ? {
              name: item.lender.name,
              email: item.lender.email ?? null,
              phone: item.lender.phone ?? null
            }
          : null
      } as ReferralListItem;
    }),
    total,
    surveyCoverage,
    page: effectivePage,
    pageSize: shouldPaginate ? effectivePageSize : total,
    summary: {
      total,
      closedDeals,
      closeRate,
      activeReferrals
    }
  };
}

/**
 * Referrals waiting on the signed-in agent, across every page. Runs the same
 * `getReferrals` pipeline the list uses so the sidebar badge can never disagree
 * with the "Waiting on you" group.
 */
export async function getAgentNeedsUpdateCount(session: Session | null): Promise<number> {
  if (session?.user?.role !== 'agent') {
    return 0;
  }

  try {
    const data = await getReferrals({ session, fetchAll: true });
    return data.items.reduce((count, item) => (item.needsUpdate ? count + 1 : count), 0);
  } catch (error) {
    console.error('Failed to compute agent needs-update count', error);
    return 0;
  }
}

export async function getReferralById(id: string) {
  const session = await getCurrentSession();
  await connectMongo();
  const referral = await Referral.findOne({ _id: id, deletedAt: null })
    .populate<{ assignedAgent: { _id: Types.ObjectId; name: string; email?: string; phone?: string; ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null } }>(
      'assignedAgent',
      'name email phone ahaDesignation'
    )
    .populate<{ buySideAgent: { _id: Types.ObjectId; name: string; email?: string; phone?: string; ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null } }>(
      'buySideAgent',
      'name email phone ahaDesignation'
    )
    .populate<{ sellSideAgent: { _id: Types.ObjectId; name: string; email?: string; phone?: string; ahaDesignation?: 'AHA' | 'AHA_OOS' | 'AGIT' | null } }>(
      'sellSideAgent',
      'name email phone ahaDesignation'
    )
    .populate<{ lender: { _id: Types.ObjectId; name: string; email?: string; phone?: string } }>(
      'lender',
      'name email phone'
    )
    .populate<{ buyer: { _id: Types.ObjectId; name: string } }>('buyer')
    .lean<ReferralDocument>();
  if (!referral) return null;

  const payments = await Payment.find({ referralId: referral._id })
    .sort({ createdAt: -1 })
    .populate('agentId', 'name')
    .lean();
  const daysInStatus = differenceInDays(new Date(), referral.statusLastUpdated ?? referral.createdAt);

  const viewerRole = session?.user?.role ?? 'viewer';
  let viewerAgentIdForDetail: string | null = null;
  if (viewerRole === 'agent' && session?.user?.id) {
    const viewerAgent = await Agent.findOne({ userId: session.user.id }).select('_id').lean<{ _id: Types.ObjectId } | null>();
    viewerAgentIdForDetail = viewerAgent?._id ? viewerAgent._id.toString() : null;
  }
  const adminUsers = (await User.find({ role: 'admin', email: { $ne: null } })
    .select('name email')
    .lean()) as Array<{ name?: string | null; email?: string | null }>;

  const feeBreakdownSentByIds = [
    ...new Set(
      (payments as any[])
        .map((p) => p.feeBreakdownEmailSentBy)
        .filter(
          (s): s is string =>
            typeof s === 'string' &&
            s !== 'cron' &&
            s !== 'system' &&
            Types.ObjectId.isValid(s)
        )
    ),
  ];
  const sentByUserMap = new Map<
    string,
    { id: string; name: string | null; email: string | null }
  >();
  if (feeBreakdownSentByIds.length > 0) {
    const users = await User.find({
      _id: { $in: feeBreakdownSentByIds.map((id) => new Types.ObjectId(id)) },
    })
      .select('_id name email')
      .lean() as Array<{ _id: Types.ObjectId; name?: string | null; email?: string | null }>;
    for (const u of users) {
      const id = u._id.toString();
      sentByUserMap.set(id, {
        id,
        name: typeof u.name === 'string' && u.name.trim() ? u.name : null,
        email: typeof u.email === 'string' && u.email ? u.email : null,
      });
    }
  }
  const adminContacts = adminUsers.map((admin) => ({
    name: typeof admin.name === 'string' && admin.name.trim() ? admin.name : null,
    email: typeof admin.email === 'string' && admin.email ? admin.email : null,
  }));
  const notes = (referral.notes ?? []).map((note: any) => ({
    id: note._id.toString(),
    authorName: note.authorName,
    authorRole: note.authorRole,
    content: note.content,
    createdAt: note.createdAt instanceof Date ? note.createdAt.toISOString() : new Date(note.createdAt).toISOString(),
    hiddenFromAgent: note.hiddenFromAgent,
    hiddenFromMc: note.hiddenFromMc,
    emailedTargets: Array.isArray(note.emailedTargets) ? note.emailedTargets : [],
    pinned: Boolean(note.pinned),
    pinnedAt: note.pinnedAt ? new Date(note.pinnedAt).toISOString() : null
  }));

  const filteredNotes = notes.filter((note) => isNoteVisibleTo(note, viewerRole));
  const lastActivity = resolveLastActivity(filteredNotes, viewerRole);
  const { needsUpdate } = resolveNeedsUpdate({
    status: referral.status,
    statusChangedAt: referral.statusLastUpdated ?? null,
    createdAt: referral.createdAt,
    referralDate: referral.referralDate ?? null,
    lastNoteAt: lastActivity?.at ?? null,
    lastAutoReminderSentAt: referral.lastAutoReminderSentAt ?? null,
    lastManualReminderSentAt: referral.lastManualReminderSentAt ?? null,
    lastUpdateRequestResponseNotifiedAt: referral.lastUpdateRequestResponseNotifiedAt ?? null
  });

  // Compute hasAhaOosAgentAttached: check if any attached agent has ahaDesignation === 'AHA_OOS'
  const hasAhaOosAgentAttached = Boolean(
    (referral.assignedAgent as any)?.ahaDesignation === 'AHA_OOS' ||
    (referral.buySideAgent as any)?.ahaDesignation === 'AHA_OOS' ||
    (referral.sellSideAgent as any)?.ahaDesignation === 'AHA_OOS'
  );

  // Compute hasAhaDesignatedAgentAttached: check if any attached agent has ahaDesignation in ['AHA', 'AHA_OOS', 'AGIT']
  const hasAhaDesignatedAgentAttached = Boolean(
    ((referral.assignedAgent as any)?.ahaDesignation === 'AHA' || (referral.assignedAgent as any)?.ahaDesignation === 'AHA_OOS' || (referral.assignedAgent as any)?.ahaDesignation === 'AGIT') ||
    ((referral.buySideAgent as any)?.ahaDesignation === 'AHA' || (referral.buySideAgent as any)?.ahaDesignation === 'AHA_OOS' || (referral.buySideAgent as any)?.ahaDesignation === 'AGIT') ||
    ((referral.sellSideAgent as any)?.ahaDesignation === 'AHA' || (referral.sellSideAgent as any)?.ahaDesignation === 'AHA_OOS' || (referral.sellSideAgent as any)?.ahaDesignation === 'AGIT')
  );

  // Compute hasAhaAgentAttached: check if any attached agent has ahaDesignation === 'AHA' (not OOS, not AGIT)
  const hasAhaAgentAttached = Boolean(
    (referral.assignedAgent as any)?.ahaDesignation === 'AHA' ||
    (referral.buySideAgent as any)?.ahaDesignation === 'AHA' ||
    (referral.sellSideAgent as any)?.ahaDesignation === 'AHA'
  );

  // Check if fee breakdown auto-send should be enabled (disabled for AHA and AGIT agents)
  const hasAhaOrAgitAgent = Boolean(
    (referral.assignedAgent as any)?.ahaDesignation === 'AHA' ||
    (referral.assignedAgent as any)?.ahaDesignation === 'AGIT' ||
    (referral.buySideAgent as any)?.ahaDesignation === 'AHA' ||
    (referral.buySideAgent as any)?.ahaDesignation === 'AGIT' ||
    (referral.sellSideAgent as any)?.ahaDesignation === 'AHA' ||
    (referral.sellSideAgent as any)?.ahaDesignation === 'AGIT'
  );
  const feeBreakdownAutoSendEnabled = !hasAhaOrAgitAgent;
  const viewerAssignedSide =
    viewerRole === 'agent' && viewerAgentIdForDetail
      ? resolveAgentSideForReferral(
          {
            buySideAgent: (referral.buySideAgent as any)?._id?.toString?.() ?? null,
            sellSideAgent: (referral.sellSideAgent as any)?._id?.toString?.() ?? null,
            assignedAgent: (referral.assignedAgent as any)?._id?.toString?.() ?? null,
            dealSide: referral.dealSide ?? null,
            clientType: referral.clientType,
          },
          viewerAgentIdForDetail
        ) ??
        pickPrimarySideForReferral({
          buySideAgent: (referral.buySideAgent as any)?._id?.toString?.() ?? null,
          sellSideAgent: (referral.sellSideAgent as any)?._id?.toString?.() ?? null,
          assignedAgent: (referral.assignedAgent as any)?._id?.toString?.() ?? null,
          dealSide: referral.dealSide ?? null,
          clientType: referral.clientType,
        })
      : null;

  return {
    ...referral,
    _id: referral._id.toString(),
    loanFileNumber: displayLoanFileNumber(referral.loanFileNumber),
    fixtureFubApproval: process.env.FUB_MOCK_FIXTURE_MODE === 'true' && canUseMockFubFixture(),
    createdAt: referral.createdAt.toISOString(),
    referralDate: referral.referralDate ? referral.referralDate.toISOString() : null,
    assignedAgent: referral.assignedAgent
      ? { ...referral.assignedAgent, _id: referral.assignedAgent._id.toString() }
      : null,
    buySideAgent: referral.buySideAgent
      ? { ...referral.buySideAgent, _id: referral.buySideAgent._id.toString() }
      : null,
    sellSideAgent: referral.sellSideAgent
      ? { ...referral.sellSideAgent, _id: referral.sellSideAgent._id.toString() }
      : null,
    lender: referral.lender ? { ...referral.lender, _id: referral.lender._id.toString() } : null,
    hasAhaOosAgentAttached,
    hasAhaDesignatedAgentAttached,
    hasAhaAgentAttached,
    feeBreakdownAutoSendEnabled,
    payments: payments.map((payment: any) => {
      const sentBy = payment.feeBreakdownEmailSentBy ?? null;
      const sentByStr =
        typeof sentBy === 'string' ? sentBy : sentBy?.toString?.() ?? null;
      const sentByUser =
        sentByStr && sentByStr !== 'cron' && sentByStr !== 'system'
          ? sentByUserMap.get(sentByStr) ?? null
          : null;
      const paymentSide = payment.side === 'buy' || payment.side === 'sell' ? payment.side : null;
      const isCrossSideReadOnly =
        viewerRole === 'agent' &&
        (viewerAssignedSide === 'buy' || viewerAssignedSide === 'sell') &&
        (paymentSide === 'buy' || paymentSide === 'sell') &&
        paymentSide !== viewerAssignedSide;
      const serializedPayment = {
        _id: payment._id.toString(),
        status: payment.status,
        expectedAmountCents: isCrossSideReadOnly ? null : payment.expectedAmountCents ?? 0,
        receivedAmountCents: isCrossSideReadOnly ? null : payment.receivedAmountCents ?? 0,
        netReferralFeePaidCents: isCrossSideReadOnly ? null : payment.netReferralFeePaidCents ?? null,
        invoiceDate: payment.invoiceDate ? payment.invoiceDate.toISOString() : null,
        paidDate: payment.paidDate ? payment.paidDate.toISOString() : null,
        closingDate: payment.closingDate ? payment.closingDate.toISOString() : null,
        underContractDate: payment.underContractDate ? payment.underContractDate.toISOString() : null,
        createdAt: payment.createdAt ? payment.createdAt.toISOString() : null,
        updatedAt: payment.updatedAt ? payment.updatedAt.toISOString() : null,
        terminatedReason: payment.terminatedReason ?? null,
        agentAttribution: payment.agentAttribution ?? null,
        propertyAddress: payment.propertyAddress ?? null,
        propertyCity: payment.propertyCity ?? null,
        propertyState: payment.propertyState ?? null,
        propertyPostalCode: payment.propertyPostalCode ?? null,
        propertyPostalCodeSource: payment.propertyPostalCodeSource ?? null,
        agent:
          payment.agentId
            ? {
                id:
                  typeof payment.agentId === 'string'
                    ? payment.agentId
                    : payment.agentId instanceof Types.ObjectId
                    ? payment.agentId.toString()
                    : payment.agentId._id?.toString?.() ?? '',
                name:
                  typeof payment.agentId === 'object' && payment.agentId !== null && 'name' in payment.agentId
                    ? (payment.agentId as { name?: string | null }).name ?? null
                    : null,
              }
            : null,
        usedAfc: isCrossSideReadOnly ? undefined : Boolean(payment.usedAfc),
        usedAssignedAgent: isCrossSideReadOnly ? undefined : Boolean(payment.usedAssignedAgent),
        commissionBasisPoints: isCrossSideReadOnly ? null : payment.commissionBasisPoints ?? null,
        commissionFlatFeeCents: isCrossSideReadOnly ? null : payment.commissionFlatFeeCents ?? null,
        referralFeeBasisPoints: isCrossSideReadOnly ? null : payment.referralFeeBasisPoints ?? null,
        contractPriceCents: payment.contractPriceCents ?? null,
        side: paymentSide,
        agentId:
          typeof payment.agentId === 'string'
            ? payment.agentId
            : payment.agentId instanceof Types.ObjectId
            ? payment.agentId.toString()
            : payment.agentId?._id?.toString?.() ?? null,
        isCrossSideReadOnly,
        feeBreakdownEmailSentAt: payment.feeBreakdownEmailSentAt
          ? payment.feeBreakdownEmailSentAt.toISOString()
          : null,
        feeBreakdownEmailSentBy: sentByStr,
        feeBreakdownEmailSentByUser: sentByUser,
        feeBreakdownVerificationStatus: payment.feeBreakdownVerificationStatus ?? null,
        feeBreakdownVerifiedAt: payment.feeBreakdownVerifiedAt
          ? payment.feeBreakdownVerifiedAt.toISOString()
          : null,
      };
      return serializedPayment;
    }),
    preApprovalAmountCents: typeof referral.preApprovalAmountCents === 'number' ? referral.preApprovalAmountCents : 0,
    estPurchasePriceCents: typeof referral.estPurchasePriceCents === 'number' ? referral.estPurchasePriceCents : 0,
    referralFeeDueCents: typeof referral.referralFeeDueCents === 'number' ? referral.referralFeeDueCents : 0,
    commissionBasisPoints: typeof referral.commissionBasisPoints === 'number' ? referral.commissionBasisPoints : 0,
    referralFeeBasisPoints: typeof referral.referralFeeBasisPoints === 'number' ? referral.referralFeeBasisPoints : 0,
    dealSide: referral.dealSide ?? 'buy',
    buyStatus: referral.buyStatus ?? 'New Lead',
    sellStatus: referral.sellStatus ?? 'New Lead',
    viewerAssignedSide,
    lookingInZips: Array.isArray(referral.lookingInZips)
      ? referral.lookingInZips
      : referral.lookingInZip
      ? [referral.lookingInZip]
      : [],
    origin:
      referral.origin === 'agent' || referral.origin === 'mc' || referral.origin === 'admin'
        ? referral.origin
        : 'admin',
    timeline: referral.timeline ?? 'not_specified',
    daysInStatus,
    needsUpdate,
    lastActivity,
    statusChangedAt: referral.statusLastUpdated ? referral.statusLastUpdated.toISOString() : null,
    statusLastUpdated: referral.statusLastUpdated ? referral.statusLastUpdated.toISOString() : null,
    audit: Array.isArray(referral.audit)
      ? referral.audit.map((entry) => ({
          field: typeof entry.field === 'string' ? entry.field : undefined,
          newValue:
            typeof entry.newValue === 'string'
              ? entry.newValue
              : entry.newValue != null
              ? String(entry.newValue)
              : undefined,
          timestamp:
            entry.timestamp instanceof Date
              ? entry.timestamp.toISOString()
              : typeof entry.timestamp === 'string'
              ? entry.timestamp
              : null,
        }))
      : [],
    notes: filteredNotes,
    adminContacts,
    viewerRole
  };
}

export async function getAdjacentReferralIds(
  currentId: string,
  params: GetReferralsParams
): Promise<{ prevId: string | null; nextId: string | null }> {
  const { sortBy, sortDirection } = params;
  await connectMongo();

  const { query, empty } = await buildReferralFilterQuery(params);

  if (empty) {
    return { prevId: null, nextId: null };
  }

  const sortObject = getSortObject(sortBy, sortDirection);
  const { referralQueryFilter } = await resolveReferralListFilters(query, params);
  const ids = sortByReceivedDate(params)
    ? await receivedReferralIds(referralQueryFilter, sortDirection)
    : await Referral.find(referralQueryFilter).sort(sortObject).select('_id').lean<{ _id: Types.ObjectId }[]>();

  const currentIndex = ids.findIndex((doc) => String(doc._id) === currentId);
  if (currentIndex === -1) {
    return { prevId: null, nextId: null };
  }

  const prevId = currentIndex > 0 ? String(ids[currentIndex - 1]._id) : null;
  const nextId = currentIndex < ids.length - 1 ? String(ids[currentIndex + 1]._id) : null;

  return { prevId, nextId };
}
