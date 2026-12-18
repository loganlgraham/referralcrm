import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { formatInTimeZone, utcToZonedTime, zonedTimeToUtc } from 'date-fns-tz';
import {
  addDays,
  addHours,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  endOfDay,
  format,
  startOfDay,
  endOfMonth,
  startOfHour,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMonths,
  subYears
} from 'date-fns';
import { connectMongo } from '@/lib/mongoose';
import { getCurrentSession } from '@/lib/auth';
import {
  DEFAULT_AGENT_COMMISSION_BPS,
  getLostReasonLabel,
  LOST_REASON_LABELS,
  type LostReason,
  type LostReasonSource
} from '@/constants/referrals';
import { zipToState, inferStateFromLocationText } from '@/utils/location';
import { Referral } from '@/models/referral';
import { Payment } from '@/models/payment';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { PreApprovalMetric } from '@/models/pre-approval-metric';
import {
  AdminTask,
  getEffectiveDueDate,
  getTaskResolvedAt,
  wasTaskResolvedOnOrBeforeDueDate,
  type AdminTaskLean
} from '@/models/admin-task';
import { Activity } from '@/models/activity';
import {
  isAfcEligibleDeal,
  resolveDealSideForMetrics,
} from '@/lib/server/referral-sides';
import {
  AHA_NEUTRAL_SCORE,
  compareAhaRankedAgents,
  computeAhaReliabilityFactor,
  computeCappedActivityUsageScore,
  normalizeAhaKpiMap
} from '@/lib/server/aha-leaderboard-scoring';
import { resolvePushbackMetricsInTimeframe } from '@/lib/server/pushback-metrics';
import {
  resolveTerminatedDealLostFeeCents,
  resolveTerminationReportDate
} from '@/lib/server/terminated-deal-fee';
import { isAttributableLoss } from '@/lib/server/lost-attribution';
import { isDashboardInternalAdminRequest } from '@/lib/server/dashboard-internal-request';
import { buildConversionFunnel, type FunnelReferralInput } from '@/lib/server/conversion-funnel';
import {
  computeCohortCloseRate,
  isClosingInNonTerminatedMonth,
  isDealClosedInWindow,
  isTotalFutureClosingStatus,
  resolveDealClosingDate,
  safePercent,
  summarizeAttachRate,
  type DealClosingDateInput
} from '@/lib/server/dashboard-math';
import { SLA_THRESHOLDS } from '@/utils/sla-insights';
import { firstClosingByReferral } from '@/lib/contract-to-close';
import {
  getPaymentAgentDesignation as sharedGetPaymentAgentDesignation,
  getPaymentAgentId,
  getReferralDesignation as sharedGetReferralDesignation,
  type NetworkDesignation
} from '@/lib/server/referral-designation';
import {
  DASHBOARD_TIME_ZONE,
  buildTimeframeBuckets,
  getPreviousPeriodRange,
  getReferralTimeframeAnchor,
  getTimeframeBucketKey,
  groupTrendByTimeframe,
  isWithinTimeframe as isDateWithinDashboardTimeframe,
  parseTimeframe,
  type TimeframeInfo,
  type TrendPoint
} from '@/lib/server/dashboard/timeframe';
import { parseNetworkList, serializeNetworkList } from '@/utils/network-filter';
import { selectReferralCohortPayments } from '@/lib/server/dashboard/cohort-payments';

export const dynamic = 'force-dynamic';

interface DashboardRequestContext {
  referralMatch: Record<string, unknown>;
  paymentMatch: Record<string, unknown>;
  timeframe: TimeframeInfo;
  /** Selected networks; null means all referrals, including undesignated ones. */
  networkFilter: Set<NetworkDesignation> | null;
}

interface AggregatedPayment {
  _id: Types.ObjectId;
  agentId?: Types.ObjectId | null;
  side?: 'buy' | 'sell' | null;
  status:
    | 'under_contract'
    | 'past_inspection'
    | 'past_appraisal'
    | 'clear_to_close'
    | 'closed'
    | 'payment_sent'
    | 'paid'
    | 'terminated';
  expectedAmountCents: number;
  receivedAmountCents: number;
  contractPriceCents?: number | null;
  commissionFlatFeeCents?: number | null;
  commissionBasisPoints?: number | null;
  closingDate?: Date | null;
  closingDatePushbackCount?: number | null;
  closingDatePushbacks?: Array<{
    previousClosingDate?: Date | null;
    nextClosingDate?: Date | null;
    pushedBackDays?: number | null;
    actorRole?: string | null;
    actorId?: Types.ObjectId | null;
    timestamp?: Date | null;
  }> | null;
  terminatedReason?: 'inspection' | 'appraisal' | 'financing' | 'changed_mind' | null;
  terminatedAt?: Date | null;
  terminatedExpectedAmountCents?: number | null;
  referralFeeBasisPoints?: number | null;
  underContractDate?: Date | null;
  paidDate?: Date | null;
  invoiceDate?: Date | null;
  updatedAt: Date;
  usedAfc?: boolean;
  usedAssignedAgent?: boolean;
  agentAttribution?: 'AHA' | 'AHA_OOS' | 'OUTSIDE_AGENT' | null;
  referral: {
    _id: Types.ObjectId;
    borrower?: { name?: string | null };
    createdAt: Date;
    referralDate?: Date | null;
    source: 'Lender' | 'MC';
    endorser?: string;
    origin?: 'agent' | 'mc' | 'admin' | '';
    org?: 'AFC' | 'AHA';
    clientType?: 'Seller' | 'Buyer' | 'Both' | null;
    dealSide?: 'buy' | 'sell' | null;
    buyStatus?: string | null;
    sellStatus?: string | null;
    lookingInZip?: string;
    lookingInZips?: string[] | null;
    propertyAddress?: string;
    propertyCity?: string;
    propertyState?: string;
    propertyPostalCode?: string;
    borrowerCurrentAddress?: string;
    closedPriceCents?: number;
    estPurchasePriceCents?: number;
    referralFeeDueCents?: number;
    referralFeeBasisPoints?: number;
    commissionBasisPoints?: number;
    ahaBucket?: 'AHA' | 'AHA_OOS' | null;
    assignedAgent?: Types.ObjectId | null;
    buySideAgent?: Types.ObjectId | null;
    sellSideAgent?: Types.ObjectId | null;
    inboundEmail?: { channel?: string | null; routeHint?: string | null; messageId?: string | null };
    lender?: Types.ObjectId | null;
    status?: string;
    preApprovalAmountCents?: number;
    sla?: {
      daysToContract?: number | null;
      daysToClose?: number | null;
      timeToFirstAgentAttemptHours?: number | null;
      timeToFirstAgentContactHours?: number | null;
      timeToAssignmentHours?: number | null;
      contractToCloseMinutes?: number | null;
      closedToPaidMinutes?: number | null;
      previousContractToCloseMinutes?: number | null;
      previousClosedToPaidMinutes?: number | null;
      lastClosedAt?: Date | string | null;
      lastUnderContractAt?: Date | string | null;
      lastPairedAt?: Date | string | null;
    } | null;
  };
}

interface DashboardReferral {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt?: Date;
  referralDate?: Date | null;
  statusLastUpdated?: Date;
  source?: 'Lender' | 'MC' | string | null;
  endorser?: string | null;
  origin?: 'agent' | 'mc' | 'admin' | '';
  org?: 'AFC' | 'AHA';
  lookingInZip?: string;
  lookingInZips?: string[] | null;
  propertyAddress?: string;
  propertyCity?: string;
  propertyState?: string;
  propertyPostalCode?: string;
  borrowerCurrentAddress?: string;
  closedPriceCents?: number;
  estPurchasePriceCents?: number;
  referralFeeDueCents?: number;
  referralFeeBasisPoints?: number;
  commissionBasisPoints?: number;
  ahaBucket?: 'AHA' | 'AHA_OOS' | null;
  inboundEmail?: { channel?: string | null; routeHint?: string | null; messageId?: string | null };
  assignedAgent?: Types.ObjectId | null;
  buySideAgent?: Types.ObjectId | null;
  sellSideAgent?: Types.ObjectId | null;
  dealSide?: 'buy' | 'sell' | null;
  clientType?: 'Seller' | 'Buyer' | 'Both' | null;
  buyStatus?: string | null;
  sellStatus?: string | null;
  lender?: Types.ObjectId | null;
  status?: string;
  lostReason?: string | null;
  lostReasonSource?: LostReasonSource | null;
  preApprovalAmountCents?: number;
  stageOnTransfer?: string | null;
  initialNotes?: string;
  notes?: {
    content?: string;
    createdAt?: Date;
  }[];
  loanFileNumber?: string;
  borrower?: {
    name?: string;
  };
  sla?: {
    daysToContract?: number | null;
    daysToClose?: number | null;
    timeToFirstAgentAttemptHours?: number | null;
      timeToFirstAgentContactHours?: number | null;
    timeToAssignmentHours?: number | null;
    lastClosedAt?: Date | string | null;
    lastUnderContractAt?: Date | string | null;
    lastPairedAt?: Date | string | null;
  } | null;
  audit?: Array<{
    field?: string;
    previousValue?: unknown;
    newValue?: unknown;
    timestamp?: Date | string | null;
  }> | null;
}

const ACTIVE_PIPELINE_STATUSES = new Set<string>([
  'Paired',
  'In Communication',
  'Active Lead',
  'Showing Homes',
  'Under Contract',
]);
// C-14: Referral-model terminals only. Payment-style values (payment_sent,
// payment_received, paid) belong to TERMINAL_PAYMENT_STATUS_KEYS below and
// never match against `referral.status` because `normalizeReferralStatus`
// rejects them.
const TERMINAL_REFERRAL_STATUS_KEYS = new Set<string>([
  'closed',
  'lost',
  'terminated'
]);
const TERMINAL_PAYMENT_STATUS_KEYS = new Set<string>(['closed', 'payment_sent', 'payment_received', 'paid']);
const AFC_RISK_AT_RISK_SCORE_THRESHOLD = 40;
const AFC_RISK_HIGH_OUTSIDE_LOSS_RATE_THRESHOLD = 0.3;
const AFC_RISK_LOW_ATTACH_RATE_THRESHOLD = 0.7;
const AFC_RISK_MIN_HISTORICAL_SAMPLE = 3;
const AFC_RISK_STALE_DAYS = 7;
const AFC_RISK_RESURFACE_DAYS = 14;
// Showing Homes is an active pre-contract buyer stage (normalizeReferralStatus
// folds it into Active Lead elsewhere), so it must be risk-eligible too.
const AFC_RISK_TARGET_STATUS_KEYS = new Set(['active_lead', 'showing_homes', 'in_communication']);
const AFC_RISK_MC_LOSS_REASON_PREFIX = 'MC historical outside-lender loss';
const AFC_RISK_MC_ASSIGNED_AGENT_LOSS_REASON_PREFIX = 'MC history: agent used, AFC not used';
const AFC_RISK_AGENT_ASSIGNED_AGENT_LOSS_REASON_PREFIX = 'Agent history: agent used, AFC not used';
const AFC_RISK_SOURCE_PATTERN_REASON_PREFIX = 'Source/network low AFC attach';
const AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX = 'Notes mention outside/local lender intent';
const AFC_RISK_ACTIVE_BUYER_NOTE_REASON_PREFIX = 'Notes show active buyer activity';
// M-16: soft-match phrasing for lender-shopping hints; treated as a weaker
// outside-lender note signal so the `hasOutsideLenderNoteSignal` check still
// trips when only soft matches are present.
const AFC_RISK_OUTSIDE_NOTE_SOFT_REASON_PREFIX = 'Notes suggest lender-shopping';
const AFC_RISK_COUNTER_SIGNAL_REASON_PREFIX = 'Counter-signal in notes';
const NOTE_SIGNAL_STRONG_PHRASES = [
  'outside lender',
  'other lender',
  'another lender',
  'local lender',
  'credit union',
  'using own lender',
  'already with',
  'my lender',
  'their lender',
  'family lender',
  'banker',
  'loan officer',
  'already working with',
  'existing pre-approval',
  'preferred lender',
  'builder lender',
  'in-house lender',
  'seller concession',
  'shopping rates',
  'better rate',
  'locked rate',
  'lender credit',
  'cash to close',
  'needs lender asap',
  'underwriting',
  'appraisal ordered',
  'closing soon',
  'moving to',
  'switched lender',
  'switching lender'
];
const NOTE_SIGNAL_SOFT_PHRASES = [
  'shopping rates',
  'rate shopping',
  'quoted',
  'apr',
  'points',
  'fees',
  'rate quote elsewhere',
  'asked about another lender',
  'considering another lender',
  'mentioned local lender',
  'comparing lenders'
];
const NOTE_SIGNAL_ACTIVE_BUYER_PHRASES = [
  'putting in an offer',
  'writing an offer',
  'offer due',
  'offer deadline',
  'put in an offer',
  'make an offer',
  'going to see homes',
  'showing homes',
  'touring',
  'see homes',
  'tour homes',
  'deadline'
];
const NOTE_SIGNAL_SUPPRESSOR_PHRASES = [
  'staying with afc',
  'confirmed afc',
  'kept afc',
  'using afc',
  'sticking with afc',
  'sent to afc',
  'afc pre-approved',
  'afc preapproved',
  'loan file opened'
];

const TERMINATED_REASON_LABELS: Record<string, string> = {
  inspection: 'Inspection',
  appraisal: 'Appraisal',
  financing: 'Financing',
  changed_mind: 'Changed Mind',
  unknown: 'Unknown'
};

const UNDER_CONTRACT_STATUSES = new Set<AggregatedPayment['status']>([
  'under_contract',
  'past_inspection',
  'past_appraisal',
  'clear_to_close'
]);

const EXPECTED_REVENUE_STATUSES = new Set<AggregatedPayment['status']>([
  ...UNDER_CONTRACT_STATUSES,
  'closed',
  'payment_sent'
]);

const CLOSED_DEAL_STATUSES = new Set<AggregatedPayment['status']>([
  'closed',
  'payment_sent',
  'paid'
]);

const NON_TERMINATED_DEAL_STATUSES = new Set<AggregatedPayment['status']>([
  ...UNDER_CONTRACT_STATUSES,
  ...CLOSED_DEAL_STATUSES
]);

type StageOnTransferCategory = 'Pre-approved' | 'Pre-approval TBD' | 'Unknown';
const STAGE_ON_TRANSFER_CATEGORIES: readonly StageOnTransferCategory[] = [
  'Pre-approved',
  'Pre-approval TBD',
  'Unknown'
];
interface StageOnTransferDrilldownEntry {
  referralId: string;
  borrowerName: string;
  referralStatus: string;
  mcName: string;
  agentName: string;
  stageOnTransfer: StageOnTransferCategory;
  hasClosedDeal: boolean;
}

const isClosedDealEligible = (payment: AggregatedPayment): boolean =>
  CLOSED_DEAL_STATUSES.has(payment.status) &&
  payment.agentAttribution !== 'OUTSIDE_AGENT' &&
  payment.usedAssignedAgent === true;

function normalizeStatusKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function normalizeOptionalText(value: unknown): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isTerminalReferralStatus(status: unknown): boolean {
  return TERMINAL_REFERRAL_STATUS_KEYS.has(normalizeStatusKey(status));
}

function isTerminalPaymentStatus(status: unknown): boolean {
  return TERMINAL_PAYMENT_STATUS_KEYS.has(normalizeStatusKey(status));
}

function normalizeStageOnTransfer(value: unknown): StageOnTransferCategory {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');

  if (normalized === 'preapproved' || normalized === 'pncpreapproved') {
    return 'Pre-approved';
  }

  // Missing values fall back to the schema default (Pre-approval TBD), but
  // unrecognized non-empty values go to an explicit Unknown bucket so typos
  // and legacy data don't skew the before/after pre-approval comparison.
  if (normalized === 'preapprovaltbd' || normalized === '') {
    return 'Pre-approval TBD';
  }

  return 'Unknown';
}

function getOutcomeTuningMultiplier(
  sampleSize: number,
  fullConfidenceAt: number,
  minMultiplier: number,
  maxMultiplier: number
): number {
  const normalized = Math.min(1, Math.max(0, sampleSize) / Math.max(fullConfidenceAt, 1));
  return minMultiplier + (maxMultiplier - minMultiplier) * normalized;
}

function computeHistoricalRiskBoost(outsideLossRate: number, sampleSize: number): number {
  const baseBoost = Math.min(15, outsideLossRate * 100 * 0.15);
  const tuningMultiplier = getOutcomeTuningMultiplier(sampleSize, 10, 0.7, 1.1);
  const tunedBoost = Math.min(15, baseBoost * tuningMultiplier);
  return Math.round(tunedBoost * 10) / 10;
}

function prioritizeAfcRiskReasons(
  reasons: { label: string; score: number }[],
  outsideLossRate: number
): string[] {
  const isHighOutsideLoss = outsideLossRate >= AFC_RISK_HIGH_OUTSIDE_LOSS_RATE_THRESHOLD;
  return reasons
    .filter((reason) => !reason.label.startsWith(AFC_RISK_COUNTER_SIGNAL_REASON_PREFIX))
    .sort((a, b) => {
      const aPriority =
        (isHighOutsideLoss && a.label.startsWith(AFC_RISK_MC_LOSS_REASON_PREFIX) ? 2 : 0) +
        (isHighOutsideLoss && a.label.startsWith(AFC_RISK_MC_ASSIGNED_AGENT_LOSS_REASON_PREFIX) ? 2 : 0) +
          (a.label.startsWith(AFC_RISK_AGENT_ASSIGNED_AGENT_LOSS_REASON_PREFIX) ? 2 : 0) +
        (a.label.startsWith(AFC_RISK_SOURCE_PATTERN_REASON_PREFIX) ? 1 : 0) +
        (a.label.startsWith(AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX) ? 1 : 0);
      const bPriority =
        (isHighOutsideLoss && b.label.startsWith(AFC_RISK_MC_LOSS_REASON_PREFIX) ? 2 : 0) +
        (isHighOutsideLoss && b.label.startsWith(AFC_RISK_MC_ASSIGNED_AGENT_LOSS_REASON_PREFIX) ? 2 : 0) +
          (b.label.startsWith(AFC_RISK_AGENT_ASSIGNED_AGENT_LOSS_REASON_PREFIX) ? 2 : 0) +
        (b.label.startsWith(AFC_RISK_SOURCE_PATTERN_REASON_PREFIX) ? 1 : 0) +
        (b.label.startsWith(AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX) ? 1 : 0);
      if (bPriority !== aPriority) return bPriority - aPriority;
      return b.score - a.score;
    })
    .slice(0, 2)
    .map((reason) => reason.label);
}

function calculateOutstandingExpected(payment: AggregatedPayment): number {
  const outstanding = Math.max(
    (payment.expectedAmountCents ?? 0) - (payment.receivedAmountCents ?? 0),
    0
  );

  if (EXPECTED_REVENUE_STATUSES.has(payment.status)) {
    return outstanding;
  }

  if (payment.status === 'paid' && outstanding > 0) {
    return outstanding;
  }

  return 0;
}

function extractState(referral: AggregatedPayment['referral']): string;
function extractState(referral: { propertyState?: string; propertyAddress?: string; borrowerCurrentAddress?: string }): string;
function extractState(
  referral: { propertyState?: string; propertyAddress?: string; borrowerCurrentAddress?: string }
): string {
  const normalizedState = referral.propertyState?.toString().trim().toUpperCase();
  if (normalizedState) {
    return normalizedState;
  }
  const candidates = [referral.propertyAddress, referral.borrowerCurrentAddress];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = candidate.match(/,\s*([A-Za-z]{2})\s*\d{5}/);
    if (match?.[1]) {
      return match[1].toUpperCase();
    }
    const looseMatch = candidate.match(/,\s*([A-Za-z]{2})\b/);
    if (looseMatch?.[1]) {
      return looseMatch[1].toUpperCase();
    }
  }
  return 'Unknown';
}

type ReferralForState = {
  lookingInZip?: string;
  lookingInZips?: string[] | null;
  propertyState?: string;
  propertyAddress?: string;
  borrowerCurrentAddress?: string;
};

async function extractStateAsync(referral: ReferralForState): Promise<string> {
  const zips = Array.isArray(referral.lookingInZips)
    ? referral.lookingInZips.filter((z) => typeof z === 'string' && /^\d{5}$/.test(z.trim()))
    : [];
  const primaryZip =
    zips[0] ??
    (referral.lookingInZip && /^\d{5}$/.test(referral.lookingInZip.trim()) ? referral.lookingInZip.trim() : null);
  if (primaryZip) {
    const state = zipToState(primaryZip);
    if (state) return state;
  }

  const normalizedState = referral.propertyState?.toString().trim().toUpperCase();
  if (normalizedState) return normalizedState;

  const candidates = [referral.propertyAddress, referral.borrowerCurrentAddress];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = candidate.match(/,\s*([A-Za-z]{2})\s*\d{5}/);
    if (match?.[1]) return match[1].toUpperCase();
    const looseMatch = candidate.match(/,\s*([A-Za-z]{2})\b/);
    if (looseMatch?.[1]) return looseMatch[1].toUpperCase();
  }

  const fallbackTexts = [
    referral.propertyState,
    referral.propertyAddress,
    referral.borrowerCurrentAddress
  ].filter((t): t is string => Boolean(t?.toString().trim()));
  for (const text of fallbackTexts) {
    const state = await inferStateFromLocationText(text.toString().trim());
    if (state) return state;
  }

  return 'Unknown';
}

function resolveMetricDate(payment: AggregatedPayment): Date {
  if (payment.status === 'paid' && payment.paidDate) {
    return payment.paidDate;
  }
  if (payment.invoiceDate) {
    return payment.invoiceDate;
  }
  return payment.updatedAt;
}

function resolvePaymentReceivedDate(payment: AggregatedPayment): Date | null {
  if (payment.status !== 'paid') {
    return null;
  }

  if (payment.paidDate) {
    return payment.paidDate;
  }

  return payment.updatedAt ?? null;
}

function dealClosingDateInput(payment: AggregatedPayment): DealClosingDateInput {
  return { closingDate: payment.closingDate };
}

/** Closing date for closed-deal counts and generated revenue. */
function resolveClosingDate(payment: AggregatedPayment): Date | null {
  return resolveDealClosingDate(dealClosingDateInput(payment));
}

function resolveClosedDealCommercials(payment: AggregatedPayment): {
  contractPriceCents: number;
  referralFeeCents: number;
  referralFeePercent: number | null;
  commissionPercent: number;
  commissionCents: number;
} {
  const contractPriceCents =
    payment.contractPriceCents ??
    payment.referral?.closedPriceCents ??
    payment.referral?.estPurchasePriceCents ??
    0;
  const referralFeeCents = payment.referral?.referralFeeDueCents ?? 0;
  let referralFeePercent: number | null =
    typeof payment.referral?.referralFeeBasisPoints === 'number'
      ? (payment.referral.referralFeeBasisPoints ?? 0) / 100
      : null;
  if ((!referralFeePercent || referralFeePercent <= 0) && contractPriceCents > 0 && referralFeeCents > 0) {
    referralFeePercent = (referralFeeCents / contractPriceCents) * 100;
  }
  // Flat fee wins because deals entered in dollar mode store the dollar amount
  // and clear the basis points, while the referral still carries the default 3%.
  const flatFeeCents = payment.commissionFlatFeeCents ?? 0;
  if (flatFeeCents > 0) {
    return {
      contractPriceCents,
      referralFeeCents,
      referralFeePercent,
      commissionCents: flatFeeCents,
      commissionPercent: contractPriceCents > 0 ? (flatFeeCents / contractPriceCents) * 100 : 0
    };
  }
  const resolvedCommissionBasisPoints =
    (payment.commissionBasisPoints ?? 0) > 0
      ? payment.commissionBasisPoints!
      : (payment.referral?.commissionBasisPoints ?? 0) > 0
        ? payment.referral!.commissionBasisPoints!
        : DEFAULT_AGENT_COMMISSION_BPS;
  return {
    contractPriceCents,
    referralFeeCents,
    referralFeePercent,
    commissionPercent: resolvedCommissionBasisPoints / 100,
    commissionCents: (contractPriceCents * resolvedCommissionBasisPoints) / 10000
  };
}

function createDashboardContext(request: NextRequest): DashboardRequestContext {
  const timeframe = parseTimeframe(
    request.nextUrl.searchParams.get('timeframe'),
    request.nextUrl.searchParams.get('start'),
    request.nextUrl.searchParams.get('end')
  );
  const referralMatch: Record<string, unknown> = { deletedAt: null };
  const networks = parseNetworkList(request.nextUrl.searchParams.get('network'));

  return {
    referralMatch,
    paymentMatch: {},
    timeframe,
    networkFilter: networks.length > 0 ? new Set(networks) : null
  };
}

function lossDate(referral: DashboardReferral) {
  return referral.statusLastUpdated ?? referral.updatedAt ?? referral.createdAt;
}

function reasonBreakdown(rows: { reasonLabel: string }[]) {
  const counts = new Map<string, number>();
  for (const { reasonLabel } of rows) {
    counts.set(reasonLabel, (counts.get(reasonLabel) ?? 0) + 1);
  }
  return Array.from(counts, ([label, value]) => ({
    label,
    value,
    percentage: (value / rows.length) * 100
  })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function computeAverage(values: number[]): number {
  if (!values.length) return 0;
  const total = values.reduce((sum, value) => sum + value, 0);
  return total / values.length;
}

function computeMedian(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function scoreOutsideLenderNoteSignals(
  textEntries: string[]
): { score: number; reasons: { label: string; score: number }[]; confidence: 'high' | 'medium' | 'low' | null } {
  if (!textEntries.length) {
    return { score: 0, reasons: [], confidence: null };
  }
  const normalizedText = textEntries
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalizedText) {
    return { score: 0, reasons: [], confidence: null };
  }

  const strongMatches = NOTE_SIGNAL_STRONG_PHRASES.filter((phrase) => normalizedText.includes(phrase));
  const softMatches = NOTE_SIGNAL_SOFT_PHRASES.filter((phrase) => normalizedText.includes(phrase));
  const activeBuyerMatches = NOTE_SIGNAL_ACTIVE_BUYER_PHRASES.filter((phrase) => normalizedText.includes(phrase));
  const suppressorMatches = NOTE_SIGNAL_SUPPRESSOR_PHRASES.filter((phrase) => normalizedText.includes(phrase));

  let score = 0;
  const reasons: { label: string; score: number }[] = [];
  let confidence: 'high' | 'medium' | 'low' | null = null;

  if (strongMatches.length > 0) {
    const strongScore = Math.min(35, 25 + (strongMatches.length - 1) * 5);
    score += strongScore;
    reasons.push({ label: `${AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX} (${strongMatches[0]})`, score: strongScore });
    confidence = 'high';
  } else if (softMatches.length > 0) {
    const softScore = Math.min(18, 10 + (softMatches.length - 1) * 4);
    score += softScore;
    reasons.push({ label: `${AFC_RISK_OUTSIDE_NOTE_SOFT_REASON_PREFIX} (${softMatches[0]})`, score: softScore });
    confidence = 'medium';
  }

  if (activeBuyerMatches.length > 0) {
    const activeBuyerScore = Math.min(18, 12 + (activeBuyerMatches.length - 1) * 3);
    score += activeBuyerScore;
    reasons.push({
      label: `${AFC_RISK_ACTIVE_BUYER_NOTE_REASON_PREFIX} (${activeBuyerMatches[0]})`,
      score: activeBuyerScore
    });
    confidence = confidence ?? 'medium';
  }

  if (suppressorMatches.length > 0) {
    const reduction = Math.min(20, 12 + (suppressorMatches.length - 1) * 4);
    const outsideLenderScore = reasons
      .filter(
        (reason) =>
          reason.label.startsWith(AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX) ||
          reason.label.startsWith(AFC_RISK_OUTSIDE_NOTE_SOFT_REASON_PREFIX)
      )
      .reduce((sum, reason) => sum + Math.max(0, reason.score), 0);
    score -= Math.min(reduction, outsideLenderScore);
    reasons.push({ label: `Counter-signal in notes (${suppressorMatches[0]})`, score: -reduction });
    if (score === 0) {
      confidence = 'low';
    }
  }

  return { score: Math.round(score * 10) / 10, reasons, confidence };
}

function getSlaMetricDate(
  referral: AggregatedPayment['referral'] | DashboardReferral,
  fallback: Date | null = null
): Date | null {
  const sla = referral.sla;
  if (!sla) return fallback;
  return (
    (sla.lastClosedAt ? new Date(sla.lastClosedAt) : null) ??
    (sla.lastUnderContractAt ? new Date(sla.lastUnderContractAt) : null) ??
    (sla.lastPairedAt ? new Date(sla.lastPairedAt) : null) ??
    fallback
  );
}

function formatTerminatedAddress(referral: AggregatedPayment['referral']): string {
  const parts = [referral.propertyAddress, referral.propertyCity, referral.propertyState].filter(
    (part): part is string => Boolean(part && part.toString().trim())
  );
  if (parts.length) {
    return parts.join(', ');
  }
  return 'Unknown address';
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Response-time instrumentation: log total wall-clock time for GET /api/dashboard
  // so we can catch regressions without a heavy APM integration.
  const requestStartedAt = Date.now();
  await connectMongo();
  const session = await getCurrentSession();

  // Allow CRON_SECRET bearer to call this endpoint as an admin (used by scheduled report jobs).
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const isCronAdmin = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  const isInternalAdmin = isDashboardInternalAdminRequest(request);
  if (!session && !isCronAdmin && !isInternalAdmin) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const attachDebugEnabled =
    request.nextUrl.searchParams.get('attachDebug') === '1' && session?.user?.role === 'admin';
  const attachDebugDealId = request.nextUrl.searchParams.get('attachDealId')?.trim() || null;

  const context = createDashboardContext(request);
  const { referralMatch, timeframe } = context;

  const role = isInternalAdmin ? 'admin' : session?.user?.role ?? (isCronAdmin ? 'admin' : null);
  const userId = session?.user?.id;

  let missingProfile = false;

  if (role === 'mc' && userId) {
    const lender = await LenderMC.findOne({ userId }).select('_id');
    if (!lender) {
      missingProfile = true;
    } else {
      referralMatch.lender = lender._id as Types.ObjectId;
    }
  }

  if (role === 'agent' && userId) {
    const agent = await Agent.findOne({ userId }).select('_id');
    if (!agent) {
      missingProfile = true;
    } else {
      const agentId = agent._id as Types.ObjectId;
      referralMatch.$or = [
        { assignedAgent: agentId },
        { buySideAgent: agentId },
        { sellSideAgent: agentId },
      ];
    }
  }

  if (missingProfile) {
    const missingProfileDurationMs = Date.now() - requestStartedAt;
    const missingProfileResponse = NextResponse.json({
      timeframe,
      permissions: {
        canViewGlobal: role === 'admin',
        role: role ?? null
      },
      main: {
        funnel: { stages: [], terminal: { lostTotal: 0, terminatedTotal: 0, lostReasons: [] } },
        periodOverPeriod: null,
        summary: {
          totalReferrals: 0,
          contractsInTimeframe: 0,
          contractsList: [],
          dealsClosed: 0,
          dealsClosedInTimeframe: 0,
          dealsUnderContract: 0,
          pendingClosings: 0,
          pendingClosingsThisMonth: 0,
          pendingClosingsNextMonth: 0,
          pendingClosingsList: [],
          pendingClosingsThisMonthList: [],
          pendingClosingsNextMonthList: [],
          expectedRevenueFromPendingClosingsCents: 0,
          generatedRevenueList: [],
          closedNotPaidList: [],
          dealsClosedList: [],
          averageDaysClosedToPaidList: [],
          closeRate: 0,
          cohortClosedDeals: 0,
          afcDealsLost: 0,
          afcDealsLostList: [],
          afcAttachRate: 0,
          ahaDealsLost: 0,
          ahaDealsLostList: [],
          ahaAttachRate: 0,
          ahaOosDealsLost: 0,
          ahaOosDealsLostList: [],
          ahaOosAttachRate: 0,
          attachRates: {
            afc: summarizeAttachRate([]),
            aha: summarizeAttachRate([]),
            ahaOos: summarizeAttachRate([]),
            agit: summarizeAttachRate([])
          },
          currentPipeline: { shoppingReferrals: 0, underContractDeals: 0, valueCents: 0 },
          reportRevenue: { generatedCents: 0, receivedCents: 0, outstandingCents: 0 },
          activePipeline: 0,
          expectedRevenueCents: 0,
          realizedRevenueCents: 0,
          generatedRevenueCents: 0,
          closedNotPaidCents: 0,
          revenueRealizationRatePercent: null,
          closedNotPaidPercentOfExpected: null,
          averageDaysNewLeadToContract: 0,
          averageDaysClosedToPaid: 0,
          averageClosedDealAmountCents: 0,
          averageRevenuePerDealCents: 0,
          totalVolumeClosedCents: 0,
          averagePaAmountCents: 0,
          averageReferralFeePaidCents: 0,
          pipelineValueCents: 0,
          lostReferrals: 0
        },
        trends: {
          revenue: [],
          revenueGenerated: [],
          deals: [],
          closeRate: [],
          referrals: []
        },
        revenueBySource: [],
        revenueByEndorser: [],
        revenueByState: [],
        referralRequestsBySource: [],
        referralRequestsByEndorser: [],
        referralRequestsByState: [],
        monthlyReferrals: [],
        preApprovalConversion: {
          trend: [],
          entries: []
        },
        lostReferrals: { breakdown: [], referrals: [] },
        terminatedDeals: {
          breakdown: [],
          totalLostReferralFeeCents: 0,
          totalDeals: 0,
          estimatedDateDeals: 0,
          deals: []
        }
      },
      mc: {
        requestTrend: { all: [], aha: [], ahaOos: [] },
        revenueLeaderboard: [],
        closeRateLeaderboard: [],
        outsideLenderLossLeaderboard: [],
        requestLeaderboard: { all: [], aha: [], ahaOos: [] },
        kpiLeaderboard: { rankedMcs: [] },
        afcRiskCallList: [],
        stageOnTransferSummary: STAGE_ON_TRANSFER_CATEGORIES.map((category) => ({
          category,
          totalReferrals: 0,
          closedReferrals: 0,
          closeRate: 0
        })),
        stageOnTransferDrilldown: STAGE_ON_TRANSFER_CATEGORIES.map((category) => ({
          category,
          rows: []
        })),
        pushbackSummary: {
          distinctDealsPushedBack: 0,
          totalPushbackEvents: 0,
          averageDaysPushedBackPerEvent: 0,
          pushbackRatePercent: 0,
          byMc: []
        }
      },
      agent: {
        averageCommissionCents: 0,
        averageCommissionPercent: 0,
        commissionSampleSize: 0,
        referralLeaderboard: [],
        closeRateLeaderboard: [],
        averageClosedDealAmount: [],
        revenuePaid: [],
        revenueExpected: [],
        netRevenue: []
      },
      admin: {
        slaAverages: {
          timeToFirstAgentAttemptHours: null,
          firstAttemptSampleSize: 0,
          firstAttemptsWithinTwoHours: 0,
          timeToFirstAgentContactHours: 0,
          timeToAssignmentHours: 0,
          daysToContract: 0,
          daysToClose: 0
        },
        averageDaysNewLeadToContract: 0,
        averageDaysContractToClose: 0,
        totalReferrals: 0,
        assignedReferrals: 0,
        unassignedReferrals: 0,
        firstContactWithin24HoursRate: 0,
        firstContactWithin24HoursCount: 0,
        firstContactSampleSize: 0,
        overdueTaskCount: 0,
        dueTodayTaskCount: 0,
        completedInTimeframeCount: 0,
        onTimeTaskCompletionCount: 0,
        onTimeTaskCompletionSampleSize: 0,
        totalOpenTasks: 0,
        taskActivityTrend: {
          outstanding: [],
          completed: [],
          created: []
        },
        missingAttributionReferrals: [],
        stalePipelineCount: 0,
        stalePipelineList: []
      }
    });
    missingProfileResponse.headers.set('server-timing', `dashboard;dur=${missingProfileDurationMs}`);
    return missingProfileResponse;
  }

  const paymentMatch = Object.entries(referralMatch).reduce<Record<string, unknown>>((acc, [key, value]) => {
    acc[`referral.${key}`] = value;
    return acc;
  }, {});

  // An agent match is `$or` across the three agent slots. Prefixing the key
  // would look for a field named `$or` on the referral instead of filtering.
  const nestedAgentOr = paymentMatch['referral.$or'];
  if (Array.isArray(nestedAgentOr)) {
    delete paymentMatch['referral.$or'];
    paymentMatch.$or = nestedAgentOr.flatMap((clause) => {
      if (!clause || typeof clause !== 'object') return [];
      return [
        Object.fromEntries(
          Object.entries(clause as Record<string, unknown>).map(([field, value]) => [
            `referral.${field}`,
            value,
          ])
        ),
      ];
    });
  }

  context.paymentMatch = paymentMatch;

  const timeframeStart = timeframe.start;
  const timeframeEnd = timeframe.end;

  const referralsPromise: Promise<DashboardReferral[]> = Referral.find({
    ...referralMatch,
  })
    .select(
      'createdAt updatedAt referralDate status lostReason lostReasonSource statusLastUpdated referralFeeDueCents referralFeeBasisPoints commissionBasisPoints estPurchasePriceCents preApprovalAmountCents stageOnTransfer initialNotes notes.content notes.createdAt assignedAgent buySideAgent sellSideAgent lender org ahaBucket inboundEmail.channel inboundEmail.routeHint inboundEmail.messageId propertyAddress propertyCity propertyState propertyPostalCode borrowerCurrentAddress closedPriceCents source endorser origin dealSide clientType sla lookingInZip lookingInZips loanFileNumber borrower.name audit.field audit.previousValue audit.newValue audit.timestamp'
    )
    .lean<DashboardReferral[]>()
    .exec();

  const paymentsPromise: Promise<AggregatedPayment[]> = Payment.aggregate<AggregatedPayment>([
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
        ...paymentMatch,
        status: {
          $in: [
            'under_contract',
            'past_inspection',
            'past_appraisal',
            'clear_to_close',
            'closed',
            'payment_sent',
            'paid',
          ]
        }
      }
    },
    {
      $project: {
        _id: 1,
        agentId: 1,
        side: 1,
        status: 1,
        expectedAmountCents: 1,
        receivedAmountCents: 1,
        contractPriceCents: 1,
        commissionFlatFeeCents: 1,
        commissionBasisPoints: 1,
        closingDate: 1,
        closingDatePushbackCount: 1,
        closingDatePushbacks: 1,
        terminatedReason: 1,
        underContractDate: 1,
        paidDate: 1,
        invoiceDate: 1,
        updatedAt: 1,
        usedAfc: 1,
        usedAssignedAgent: 1,
        agentAttribution: 1,
        referral: {
          _id: '$referral._id',
          createdAt: '$referral.createdAt',
          referralDate: '$referral.referralDate',
          source: '$referral.source',
          endorser: '$referral.endorser',
          origin: '$referral.origin',
          org: '$referral.org',
          clientType: '$referral.clientType',
          dealSide: '$referral.dealSide',
          buyStatus: '$referral.buyStatus',
          sellStatus: '$referral.sellStatus',
          lookingInZip: '$referral.lookingInZip',
          lookingInZips: '$referral.lookingInZips',
          propertyAddress: '$referral.propertyAddress',
          propertyCity: '$referral.propertyCity',
          propertyState: '$referral.propertyState',
          propertyPostalCode: '$referral.propertyPostalCode',
          borrowerCurrentAddress: '$referral.borrowerCurrentAddress',
          closedPriceCents: '$referral.closedPriceCents',
          estPurchasePriceCents: '$referral.estPurchasePriceCents',
          referralFeeDueCents: '$referral.referralFeeDueCents',
          referralFeeBasisPoints: '$referral.referralFeeBasisPoints',
          commissionBasisPoints: '$referral.commissionBasisPoints',
          ahaBucket: '$referral.ahaBucket',
          assignedAgent: '$referral.assignedAgent',
          buySideAgent: '$referral.buySideAgent',
          sellSideAgent: '$referral.sellSideAgent',
          inboundEmail: '$referral.inboundEmail',
          lender: '$referral.lender',
          status: '$referral.status',
          preApprovalAmountCents: '$referral.preApprovalAmountCents',
          sla: '$referral.sla'
        }
      }
    }
  ]).exec();

  const terminatedPaymentsPromise: Promise<AggregatedPayment[]> = Payment.aggregate<AggregatedPayment>([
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
        ...paymentMatch,
        status: 'terminated'
      }
    }
  ]).exec();

  const [referrals, payments, terminatedPayments] = await Promise.all([
    referralsPromise,
    paymentsPromise,
    terminatedPaymentsPromise,
  ]);

  const paymentsWithMetric = payments.map((payment) => ({
    ...payment,
    metricDate: resolveMetricDate(payment)
  }));

  const filteredPayments = paymentsWithMetric.filter((payment) => {
    if (timeframeStart && payment.metricDate < timeframeStart) {
      return false;
    }
    if (timeframeEnd && payment.metricDate > timeframeEnd) {
      return false;
    }
    return true;
  });

  const terminatedWithMetric = terminatedPayments.map((payment) => ({
    ...payment,
    metricDate: resolveMetricDate(payment)
  }));

  const terminatedWithinTimeframe = terminatedWithMetric.filter((payment) => {
    const terminationReportDate = resolveTerminationReportDate(payment, payment.metricDate);
    if (timeframeStart && terminationReportDate < timeframeStart) {
      return false;
    }
    if (timeframeEnd && terminationReportDate > timeframeEnd) {
      return false;
    }
    return true;
  });

  const lenderIds = new Set<string>();
  const agentIds = new Set<string>();

  referrals.forEach((referral) => {
    if (referral.lender) lenderIds.add(referral.lender.toString());
    if (referral.assignedAgent) agentIds.add(referral.assignedAgent.toString());
    if (referral.buySideAgent) agentIds.add(referral.buySideAgent.toString());
    if (referral.sellSideAgent) agentIds.add(referral.sellSideAgent.toString());
  });

  // Closing and cohort metrics include deals paid or edited outside the window.
  // Their deal agents still need to be available for reporting classification.
  paymentsWithMetric.forEach((payment) => {
    if (payment.referral?.lender) lenderIds.add(payment.referral.lender.toString());
    if (payment.referral?.assignedAgent) agentIds.add(payment.referral.assignedAgent.toString());
    if (payment.agentId) agentIds.add(payment.agentId.toString());
  });

  terminatedWithMetric.forEach((payment) => {
    if (payment.referral?.lender) lenderIds.add(payment.referral.lender.toString());
    if (payment.referral?.assignedAgent) agentIds.add(payment.referral.assignedAgent.toString());
    if (payment.agentId) agentIds.add(payment.agentId.toString());
  });

  const [lenders, agents] = await Promise.all([
    lenderIds.size
      ? LenderMC.find({ _id: { $in: Array.from(lenderIds, (id) => new Types.ObjectId(id)) } }).select('name email phone npsScore includeInMetrics')
      : Promise.resolve([]),
    agentIds.size
      ? Agent.find({ _id: { $in: Array.from(agentIds, (id) => new Types.ObjectId(id)) } }).select('name email phone ahaDesignation npsScore userId includeInMetrics')
      : Promise.resolve([])
  ]);

  // People explicitly excluded from dashboard leaderboards (still counted in
  // aggregate totals/funnel/revenue). Drives per-person leaderboard filtering only.
  const excludedMcIds = new Set<string>();
  lenders.forEach((lender) => {
    if ((lender as { includeInMetrics?: boolean }).includeInMetrics === false) {
      excludedMcIds.add(lender._id.toString());
    }
  });
  const excludedAgentIds = new Set<string>();
  agents.forEach((agent) => {
    if ((agent as { includeInMetrics?: boolean }).includeInMetrics === false) {
      excludedAgentIds.add(agent._id.toString());
    }
  });
  const isMcIncludedInLeaderboards = (id: string) => !excludedMcIds.has(id);
  const isAgentIncludedInLeaderboards = (id: string) => !excludedAgentIds.has(id);

  const lenderNameMap = new Map<string, string>();
  const lenderNpsMap = new Map<string, number | null>();
  lenders.forEach((lender) => {
    const id = lender._id.toString();
    lenderNameMap.set(id, lender.name || 'Unnamed MC');
    lenderNpsMap.set(id, (lender as { npsScore?: number | null }).npsScore ?? null);
  });

  const agentNameMap = new Map<string, string>();
  const agentUserIdToAgentIdMap = new Map<string, string>();
  agents.forEach((agent) => {
    const id = agent._id.toString();
    agentNameMap.set(id, agent.name || 'Unnamed Agent');
    const userId = (agent as { userId?: Types.ObjectId | null }).userId;
    if (userId) {
      agentUserIdToAgentIdMap.set(userId.toString(), id);
    }
  });

  const agentDesignationMap = new Map<string, 'AHA' | 'AHA_OOS' | 'AGIT' | null>();
  const agentNpsMap = new Map<string, number | null>();
  agents.forEach((agent) => {
    const id = agent._id.toString();
    agentDesignationMap.set(id, agent.ahaDesignation ?? null);
    agentNpsMap.set(id, (agent as { npsScore?: number | null }).npsScore ?? null);
  });

  const getAgentDesignation = (payment: AggregatedPayment): NetworkDesignation | null =>
    sharedGetPaymentAgentDesignation(payment, agentDesignationMap);

  const getReferralDesignation = (referral: DashboardReferral): NetworkDesignation | null =>
    sharedGetReferralDesignation(referral, agentDesignationMap);

  // Email, CSV and dashboard deal metrics all follow the agent on that deal.
  // Intake routing remains owned by referral-routing.ts and is never changed here.
  const getPaymentNetworkDesignation = getAgentDesignation;

  const selectedNetworks = context.networkFilter;
  const matchesNetwork = (designation: NetworkDesignation | null) => {
    if (selectedNetworks === null) return true;
    return designation !== null && selectedNetworks.has(designation);
  };

  const paymentsByNetwork =
    context.networkFilter === null
      ? paymentsWithMetric
      : paymentsWithMetric.filter((payment) => matchesNetwork(getPaymentNetworkDesignation(payment)));

  const filteredPaymentsByNetwork =
    context.networkFilter === null
      ? filteredPayments
      : filteredPayments.filter((payment) => matchesNetwork(getPaymentNetworkDesignation(payment)));

  // M-37: delegate to the module-level helper; the local name is preserved.
  const moduleIsWithinTimeframe = isDateWithinDashboardTimeframe;
  const isWithinTimeframe = (date: Date | string | null | undefined) =>
    moduleIsWithinTimeframe(date instanceof Date ? date : date ? new Date(date) : null, timeframe);
  const isPaymentReceivedInTimeframe = (payment: AggregatedPayment): boolean =>
    isWithinTimeframe(resolvePaymentReceivedDate(payment));

  const referralsByNetwork =
    context.networkFilter === null
      ? referrals
      : referrals.filter((referral) => matchesNetwork(getReferralDesignation(referral)));
  // Close rates follow the assigned-agent referral cohort in both numerator and
  // denominator. Individual closing/revenue counts use the agent on each deal.
  const referralCohortPayments = selectReferralCohortPayments(paymentsWithMetric, referralsByNetwork);

  // M-1: anchor the referral-in-timeframe check on min(referralDate, createdAt)
  // so a back-dated referralDate counts in the correct period per AGENTS.md.
  const filteredReferrals = referralsByNetwork.filter((referral) => {
    const anchor = getReferralTimeframeAnchor(referral);
    return anchor ? isWithinTimeframe(anchor) : false;
  });

  const terminatedWithinNetwork =
    context.networkFilter === null
      ? terminatedWithinTimeframe
      : terminatedWithinTimeframe.filter((payment) => matchesNetwork(getPaymentNetworkDesignation(payment)));
  const terminatedByNetwork =
    context.networkFilter === null
      ? terminatedWithMetric
      : terminatedWithMetric.filter((payment) => matchesNetwork(getPaymentNetworkDesignation(payment)));

  const totalReferrals = filteredReferrals.length;
  const referralRequestsBySourceMap = new Map<string, number>();
  const referralRequestsByEndorserMap = new Map<string, number>();
  const referralRequestsByStateMap = new Map<string, number>();
  // C-16: precompute state once per referral id and reuse across both the
  // referral-requests pass and the revenue-by-state pass below.
  const referralStateCache = new Map<string, string>();
  const resolveReferralState = async (referral: ReferralForState | undefined | null): Promise<string> => {
    if (!referral) return 'Unknown';
    const cacheKey = (referral as { _id?: { toString(): string } })._id?.toString();
    if (cacheKey && referralStateCache.has(cacheKey)) {
      return referralStateCache.get(cacheKey) as string;
    }
    const state = await extractStateAsync(referral);
    if (cacheKey) referralStateCache.set(cacheKey, state);
    return state;
  };
  for (const referral of filteredReferrals) {
    const source = String(referral.source ?? 'Unknown');
    referralRequestsBySourceMap.set(source, (referralRequestsBySourceMap.get(source) ?? 0) + 1);
    const endorser = referral.endorser?.trim() || 'Unattributed';
    referralRequestsByEndorserMap.set(endorser, (referralRequestsByEndorserMap.get(endorser) ?? 0) + 1);
    const state = await resolveReferralState(referral as ReferralForState);
    referralRequestsByStateMap.set(state, (referralRequestsByStateMap.get(state) ?? 0) + 1);
  }
  // A later closing belongs to the cohort when the referral was received.
  // Its closing date only determines closing-volume metrics, not conversion.
  const filteredReferralIds = new Set(filteredReferrals.map((r) => r._id.toString()));
  
  const channelCohortClosedDeals = referralCohortPayments.filter(
    (payment) => isClosedDealEligible(payment) && filteredReferralIds.has(payment.referral._id.toString())
  );
  const dealsClosedForCloseRate = channelCohortClosedDeals;

  // Deals closed in the selected period: closing date, not the day the deal
  // was marked paid or invoiced. Payment Received still counts — the status
  // moved past Closed — but it counts in the month it closed.
  const dealsClosedInTimeframe = paymentsByNetwork.filter(
    (payment) =>
      isClosedDealEligible(payment) &&
      isDealClosedInWindow(dealClosingDateInput(payment), timeframeStart, timeframeEnd)
  );
  const allClosedDealsInNetwork = paymentsByNetwork.filter((payment) => CLOSED_DEAL_STATUSES.has(payment.status));
  // MC closed-deal leaderboards use the same recorded closing-date window.
  const allClosedDealsInTimeframe = allClosedDealsInNetwork.filter((payment) =>
    isDealClosedInWindow(dealClosingDateInput(payment), timeframeStart, timeframeEnd)
  );
  // Pushback metrics must count any non-terminated deal whose closing date was moved,
  // not just already-closed deals. Include events where the pushback timestamp falls in
  // the timeframe even if the payment itself hasn't been updated since. Entries without
  // a timestamp (legacy rows) fall back to the payment's updatedAt, mirroring
  // resolvePushbackMetricsInTimeframe.
  const pushbackEventInTimeframe = (payment: AggregatedPayment): boolean => {
    if (!Array.isArray(payment.closingDatePushbacks)) return false;
    return payment.closingDatePushbacks.some((entry) =>
      entry?.timestamp
        ? isWithinTimeframe(entry.timestamp)
        : isWithinTimeframe(payment.updatedAt)
    );
  };
  // Pushback-rate denominator: non-terminated deals from referrals in the
  // timeframe cohort, plus any deal with a pushback event in the window (so a
  // pushed-back deal always appears in its own denominator). Using "payment
  // touched in window" (updatedAt) made the rate drift with unrelated edits.
  const allDealsInPushbackWindow = paymentsByNetwork.filter((payment) => {
    if (!NON_TERMINATED_DEAL_STATUSES.has(payment.status)) return false;
    return (
      filteredReferralIds.has(payment.referral._id.toString()) ||
      pushbackEventInTimeframe(payment)
    );
  });

  const closedDealReferralIds = new Set(
    dealsClosedForCloseRate.map((payment) => payment.referral._id.toString())
  );

  const stageOnTransferSummaryMap = new Map<
    StageOnTransferCategory,
    { category: StageOnTransferCategory; totalReferrals: number; closedReferrals: number }
  >();
  const stageOnTransferDrilldownMap = new Map<
    StageOnTransferCategory,
    StageOnTransferDrilldownEntry[]
  >();
  STAGE_ON_TRANSFER_CATEGORIES.forEach((category) => {
    stageOnTransferSummaryMap.set(category, { category, totalReferrals: 0, closedReferrals: 0 });
    stageOnTransferDrilldownMap.set(category, []);
  });
  filteredReferrals.forEach((referral) => {
    const category = normalizeStageOnTransfer(referral.stageOnTransfer);
    const categorySummary = stageOnTransferSummaryMap.get(category);
    const categoryDrilldown = stageOnTransferDrilldownMap.get(category);
    if (!categorySummary) {
      return;
    }
    if (!categoryDrilldown) {
      return;
    }
    const referralId = referral._id.toString();
    const hasClosedDeal = closedDealReferralIds.has(referralId);
    categorySummary.totalReferrals += 1;
    if (hasClosedDeal) {
      categorySummary.closedReferrals += 1;
    }
    const lenderId = referral.lender?.toString() ?? null;
    const agentId = referral.assignedAgent?.toString() ?? null;
    categoryDrilldown.push({
      referralId,
      borrowerName: referral.borrower?.name?.trim() || 'Unknown',
      referralStatus: referral.status ?? 'Unknown',
      mcName: lenderId ? (lenderNameMap.get(lenderId) ?? 'Unassigned MC') : 'Unassigned MC',
      agentName: agentId ? (agentNameMap.get(agentId) ?? 'Unassigned Agent') : 'Unassigned Agent',
      stageOnTransfer: category,
      hasClosedDeal
    });
  });
  const stageOnTransferSummary = STAGE_ON_TRANSFER_CATEGORIES.map((category) => {
    const categorySummary = stageOnTransferSummaryMap.get(category);
    if (!categorySummary) {
      return { category, totalReferrals: 0, closedReferrals: 0, closeRate: 0 };
    }
    return {
      category,
      totalReferrals: categorySummary.totalReferrals,
      closedReferrals: categorySummary.closedReferrals,
      closeRate: safePercent(categorySummary.closedReferrals, categorySummary.totalReferrals)
    };
  });
  const stageOnTransferDrilldown = STAGE_ON_TRANSFER_CATEGORIES.map((category) => {
    const rows = stageOnTransferDrilldownMap.get(category) ?? [];
    return {
      category,
      rows: rows.sort(
        (a, b) =>
          Number(b.hasClosedDeal) - Number(a.hasClosedDeal) ||
          a.borrowerName.localeCompare(b.borrowerName) ||
          a.referralId.localeCompare(b.referralId)
      )
    };
  });
  
  // The main dashboard counts current losses by status date, independent of the
  // received-date cohort and historical outcomes used by the conversion funnel.
  const lostReferrals = referralsByNetwork.filter(
    (referral) => referral.status === 'Lost' && isWithinTimeframe(lossDate(referral))
  );
  const now = new Date();
  const mountainNow = utcToZonedTime(now, DASHBOARD_TIME_ZONE);
  const startOfCurrentMonth = zonedTimeToUtc(startOfMonth(mountainNow), DASHBOARD_TIME_ZONE);
  const endOfCurrentMonth = zonedTimeToUtc(endOfMonth(mountainNow), DASHBOARD_TIME_ZONE);
  const startOfNextMonth = zonedTimeToUtc(startOfMonth(addMonths(mountainNow, 1)), DASHBOARD_TIME_ZONE);
  const endOfNextMonth = zonedTimeToUtc(endOfMonth(addMonths(mountainNow, 1)), DASHBOARD_TIME_ZONE);
  const dealStatuses = [
    'under_contract',
    'past_inspection',
    'past_appraisal',
    'clear_to_close',
  ];
  const dealsUnderContract = filteredPaymentsByNetwork.filter((payment) =>
    dealStatuses.includes(payment.status)
  );
  // Main "Total Future Closings" count: open pipeline (not closed / payment_sent / paid
  // / terminated), used assigned agent only; not scoped to dashboard timeframe.
  const pendingClosings = paymentsByNetwork.filter((payment) => {
    if (payment.usedAssignedAgent !== true) return false;
    return isTotalFutureClosingStatus(payment.status);
  });
  // This/next month: same month/status rules, used assigned agent only (include closed /
  // payment_sent / paid when their closing falls in the month).
  const pendingClosingsThisMonth = paymentsByNetwork.filter((payment) => {
    if (payment.usedAssignedAgent !== true) return false;
    return isClosingInNonTerminatedMonth(
      payment.status,
      payment.closingDate,
      startOfCurrentMonth,
      endOfCurrentMonth
    );
  });
  const pendingClosingsNextMonth = paymentsByNetwork.filter((payment) => {
    if (payment.usedAssignedAgent !== true) return false;
    return isClosingInNonTerminatedMonth(
      payment.status,
      payment.closingDate,
      startOfNextMonth,
      endOfNextMonth
    );
  });
  const cohortCloseRateSummary = computeCohortCloseRate(
    channelCohortClosedDeals.length,
    totalReferrals
  );

  // Identify Glenn Beck referrals early to exclude from revenue
  // Use referralsByNetwork (not filteredReferrals) to exclude all Glenn Beck referrals
  // regardless of timeframe from revenue calculations
  const glennBeckReferralIdsForExclusion = referralsByNetwork
    .filter((referral) => {
      const endorser = referral.endorser?.trim().toLowerCase();
      return endorser === 'glenn beck';
    })
    .map((r) => r._id.toString());
  const glennBeckReferralIdsSet = new Set(glennBeckReferralIdsForExclusion);
  const isRevenueEligiblePayment = (payment: AggregatedPayment) =>
    payment.agentAttribution !== 'OUTSIDE_AGENT' &&
    !glennBeckReferralIdsSet.has(payment.referral._id.toString());

  const revenueEligiblePayments = filteredPaymentsByNetwork.filter((payment) =>
    isRevenueEligiblePayment(payment)
  );
  const paidRevenueEligiblePaymentsInTimeframe = paymentsByNetwork.filter((payment) => {
    if (!isRevenueEligiblePayment(payment)) {
      return false;
    }
    if (payment.status !== 'paid') {
      return false;
    }
    return isPaymentReceivedInTimeframe(payment);
  });

  const expectedRevenueCents = revenueEligiblePayments.reduce(
    (sum, payment) => sum + calculateOutstandingExpected(payment),
    0
  );
  const realizedRevenueCents = paidRevenueEligiblePaymentsInTimeframe.reduce(
    (sum, payment) => sum + (payment.receivedAmountCents ?? 0),
    0
  );

  // Outstanding balance applies to closed AND payment_sent deals (money still
  // owed while the check is in the mail), plus partially-paid deals.
  const hasOutstandingBalance = (payment: AggregatedPayment): boolean => {
    const outstanding = (payment.expectedAmountCents ?? 0) - (payment.receivedAmountCents ?? 0);
    if (outstanding <= 0) return false;
    return (
      payment.status === 'closed' ||
      payment.status === 'payment_sent' ||
      payment.status === 'paid'
    );
  };
  const closedNotPaidCents = revenueEligiblePayments.reduce((sum, payment) => {
    if (!hasOutstandingBalance(payment)) return sum;
    const outstanding = (payment.expectedAmountCents ?? 0) - (payment.receivedAmountCents ?? 0);
    return sum + outstanding;
  }, 0);

  // Avg. days closed → paid should consider all paid deals where usedAssignedAgent is true
  // (not just revenue-eligible payments)
  const paidPayments = filteredPaymentsByNetwork.filter(
    (payment) => payment.status === 'paid' && payment.usedAssignedAgent === true
  );

  const computeDaysClosedToPaid = (payment: AggregatedPayment): number | null => {
    const end = payment.paidDate ? new Date(payment.paidDate) : null;
    if (!end) {
      return null;
    }

    const closingDate = payment.closingDate
      ? new Date(payment.closingDate)
      : payment.referral?.sla?.lastClosedAt
      ? new Date(payment.referral.sla.lastClosedAt)
      : null;

    if (end && closingDate) {
      const days = differenceInCalendarDays(end, closingDate);
      return days >= 0 ? days : null;
    }

    const storedMinutes =
      payment.referral?.sla?.closedToPaidMinutes ?? payment.referral?.sla?.previousClosedToPaidMinutes ?? null;
    if (storedMinutes != null && storedMinutes >= 0) {
      return storedMinutes / (60 * 24);
    }

    if (end) {
      const fallbackStart = closingDate ?? (payment.invoiceDate ? new Date(payment.invoiceDate) : new Date(payment.updatedAt));
      const days = differenceInCalendarDays(end, fallbackStart);
      return days >= 0 ? days : null;
    }

    return null;
  };

  const paidPaymentsWithDays = paidPayments.flatMap((payment) => {
    const days = computeDaysClosedToPaid(payment);
    if (days == null || Number.isNaN(days)) return [];
    return [{ payment, days }];
  });

  const averageDaysClosedToPaid = computeAverage(paidPaymentsWithDays.map((entry) => entry.days));

  const underContractOrLaterStatuses = new Set<AggregatedPayment['status']>([
    'under_contract',
    'past_inspection',
    'past_appraisal',
    'clear_to_close',
    'closed',
    'payment_sent',
    'paid'
  ]);
  const paymentsUnderContractOrLater = revenueEligiblePayments.filter((payment) =>
    underContractOrLaterStatuses.has(payment.status)
  );
  const averageDaysNewLeadToContract = computeAverage(
    paymentsUnderContractOrLater
      .map((payment) => {
        const storedDays = payment.referral?.sla?.daysToContract;
        if (storedDays != null && storedDays >= 0) {
          return storedDays;
        }

        // M-26: anchor on the earliest of referralDate / createdAt so a
        // referralDate backfilled later than createdAt doesn't shrink the
        // days-to-contract window.
        const referralDateValue = payment.referral?.referralDate
          ? new Date(payment.referral.referralDate)
          : null;
        const createdAtValue = payment.referral?.createdAt
          ? new Date(payment.referral.createdAt)
          : null;
        const leadStart = referralDateValue && createdAtValue
          ? (referralDateValue.getTime() < createdAtValue.getTime() ? referralDateValue : createdAtValue)
          : (referralDateValue ?? createdAtValue);
        const underContractAt = payment.referral?.sla?.lastUnderContractAt
          ? new Date(payment.referral.sla.lastUnderContractAt)
          : null;

        if (leadStart && underContractAt) {
          return differenceInCalendarDays(underContractAt, leadStart);
        }

        if (leadStart && payment.status === 'under_contract') {
          const paymentCreatedAt = new Date(payment.updatedAt);
          return differenceInCalendarDays(paymentCreatedAt, leadStart);
        }

        return null;
      })
      .filter((value): value is number => value != null && value >= 0)
  );

  const closedDealPrices = dealsClosedInTimeframe
    .map((payment) =>
      payment.contractPriceCents ??
      payment.referral?.closedPriceCents ??
      payment.referral?.estPurchasePriceCents ??
      null
    )
    .filter((value): value is number => value != null && value > 0);
  // Average revenue per deal: numerator and denominator must share the same
  // population (paid deals whose received date is in the timeframe).
  const paidDealsWithRevenueInTimeframe = paidRevenueEligiblePaymentsInTimeframe.filter(
    (payment) => (payment.receivedAmountCents ?? 0) > 0
  );
  const averageRevenuePerDealCents = paidDealsWithRevenueInTimeframe.length
    ? realizedRevenueCents / paidDealsWithRevenueInTimeframe.length
    : 0;
  const totalVolumeClosedCents = dealsClosedInTimeframe.reduce((sum, payment) => {
    const price =
      payment.contractPriceCents ??
      payment.referral?.closedPriceCents ??
      payment.referral?.estPurchasePriceCents ??
      0;
    return price > 0 ? sum + price : sum;
  }, 0);
  const averageClosedDealAmountCents = computeAverage(closedDealPrices);

  const revenueBySourceMap = new Map<string, number>();
  const revenueByEndorserMap = new Map<string, number>();
  const revenueByStateMap = new Map<string, number>();

  for (const payment of paidRevenueEligiblePaymentsInTimeframe) {
    const revenue = payment.receivedAmountCents ?? 0;
    if (revenue <= 0) continue;

    const source = payment.referral?.source ?? 'Unknown';
    revenueBySourceMap.set(source, (revenueBySourceMap.get(source) ?? 0) + revenue);

    const endorser = payment.referral?.endorser?.trim() || 'Unattributed';
    revenueByEndorserMap.set(endorser, (revenueByEndorserMap.get(endorser) ?? 0) + revenue);

    const state = await resolveReferralState(payment.referral as ReferralForState);
    revenueByStateMap.set(state, (revenueByStateMap.get(state) ?? 0) + revenue);
  }

  const averagePaAmountCents = computeAverage(
    filteredReferrals
      .map((referral) => referral.preApprovalAmountCents ?? 0)
      .filter((amount) => amount > 0)
  );

  const averageReferralFeePaidCents = computeAverage(
    paidPayments
      .map((payment) => payment.receivedAmountCents ?? 0)
      .filter((amount) => amount > 0)
  );

  const pipelineValueCents = filteredReferrals
    .filter((referral) => ACTIVE_PIPELINE_STATUSES.has((referral.status as string | undefined) ?? ''))
    .reduce((sum, referral) => sum + (referral.preApprovalAmountCents ?? 0), 0);

  const activePipeline = filteredReferrals.filter((referral) =>
    ACTIVE_PIPELINE_STATUSES.has((referral.status as string | undefined) ?? '')
  ).length;

  // A current snapshot is independent of the report's historical closing window.
  // Keep shopping referrals separate from actual contracts so the two counts do not overlap.
  const currentUnderContractDeals = paymentsByNetwork.filter((payment) => dealStatuses.includes(payment.status));
  const referralsWithOpenContracts = new Set(
    paymentsWithMetric.filter((payment) => dealStatuses.includes(payment.status))
      .map((payment) => payment.referral._id.toString())
  );
  const currentShoppingReferrals = referralsByNetwork.filter((referral) =>
    referral.status !== 'Under Contract' &&
    ACTIVE_PIPELINE_STATUSES.has(referral.status ?? '') &&
    !referralsWithOpenContracts.has(referral._id.toString())
  );
  const currentPipeline = {
    shoppingReferrals: currentShoppingReferrals.length,
    underContractDeals: currentUnderContractDeals.length,
    valueCents: currentShoppingReferrals.reduce(
      (sum, referral) => sum + Math.max(referral.preApprovalAmountCents ?? 0, 0), 0
    ) + currentUnderContractDeals.reduce(
      (sum, payment) => sum + Math.max(payment.contractPriceCents ?? payment.referral.preApprovalAmountCents ?? 0, 0), 0
    )
  };

  // Cohort conversion funnel: stage N's count = referrals whose max stage ever reached >= N.
  // Derived from referral.audit status-transition entries, with SLA timestamps and the
  // closed-deal override as fallbacks. "Showing Homes" normalizes to "Active Lead".
  // Lost / Terminated are reported as branch totals, not funnel rows.
  const funnelInputs: FunnelReferralInput[] = filteredReferrals.map((referral) => ({
    _id: referral._id,
    status: referral.status as string | undefined,
    lostReason: referral.lostReason ?? null,
    statusLastUpdated: referral.statusLastUpdated ?? null,
    createdAt: referral.createdAt ?? null,
    referralDate: referral.referralDate ?? null,
    audit: referral.audit ?? null,
    sla: referral.sla ?? null
  }));
  const conversionFunnel = buildConversionFunnel(funnelInputs, {
    closedDealReferralIds
  });

  const revenueBySource = Array.from(revenueBySourceMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const revenueByEndorser = Array.from(revenueByEndorserMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const revenueByState = Array.from(revenueByStateMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const referralRequestsBySource = Array.from(referralRequestsBySourceMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const referralRequestsByEndorser = Array.from(referralRequestsByEndorserMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const referralRequestsByState = Array.from(referralRequestsByStateMap.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const monthCandidates: Date[] = [];
  referralsByNetwork.forEach((referral) => {
    const cohortAnchor = getReferralTimeframeAnchor(referral);
    if (cohortAnchor) monthCandidates.push(utcToZonedTime(cohortAnchor, DASHBOARD_TIME_ZONE));
  });
  paymentsByNetwork.forEach((payment) => {
    if (payment.metricDate) monthCandidates.push(utcToZonedTime(payment.metricDate, DASHBOARD_TIME_ZONE));
    const closingDate = resolveClosingDate(payment);
    if (closingDate) monthCandidates.push(utcToZonedTime(closingDate, DASHBOARD_TIME_ZONE));
  });

  const preApprovalMetrics = await PreApprovalMetric.find()
    .sort({ month: 1 })
    .lean();

  preApprovalMetrics.forEach((metric) => monthCandidates.push(metric.month));

  const earliestMonth = monthCandidates.length
    ? startOfMonth(
        monthCandidates.reduce((earliest, date) => (date < earliest ? date : earliest), monthCandidates[0])
      )
    : startOfMonth(subMonths(mountainNow, 11));

  const monthBuckets: { key: string; label: string; year: number; month: number }[] = [];
  let cursor = earliestMonth;
  const finalMonth = startOfMonth(mountainNow);

  while (cursor <= finalMonth) {
    monthBuckets.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      label: cursor.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      year: cursor.getFullYear(),
      month: cursor.getMonth() + 1
    });
    cursor = startOfMonth(addMonths(cursor, 1));
  }

  const referralMonthlyMap = new Map<
    string,
    { total: number; transfers: number; ahaReferrals: number; ahaOosReferrals: number }
  >();
  const referralIdsByMonth = new Map<string, Set<string>>();
  referralsByNetwork.forEach((referral) => {
    const cohortAnchor = getReferralTimeframeAnchor(referral);
    if (!cohortAnchor) return;
    const key = formatInTimeZone(cohortAnchor, DASHBOARD_TIME_ZONE, 'yyyy-MM');
    const current =
      referralMonthlyMap.get(key) ?? { total: 0, transfers: 0, ahaReferrals: 0, ahaOosReferrals: 0 };
    current.total += 1;
    if (referral.origin === 'admin' && referral.lender) {
      current.transfers += 1;
    }
    const designation = getReferralDesignation(referral);
    if (designation === 'AHA') {
      current.ahaReferrals += 1;
    } else if (designation === 'AHA_OOS') {
      current.ahaOosReferrals += 1;
    }
    referralMonthlyMap.set(key, current);
    const ids = referralIdsByMonth.get(key) ?? new Set<string>();
    ids.add(referral._id.toString());
    referralIdsByMonth.set(key, ids);
  });

  // Generated revenue: bucket by closing date (when deal actually closed). Expected fee from closed deals.
  const dealsByClosingDate = new Map<string, { dealsClosed: number; revenueGeneratedCents: number }>();
  // Received revenue: bucket by payment-received date (paidDate, fallback updatedAt).
  const revenueReceivedByMonth = new Map<string, number>();
  paymentsByNetwork.forEach((payment) => {
    const closingDate = resolveClosingDate(payment);
    if (!isClosedDealEligible(payment)) return;

    const expectedCents = Math.max(payment.expectedAmountCents ?? 0, 0);
    const receivedCents = payment.receivedAmountCents ?? 0;

    if (closingDate) {
      const closeKey = formatInTimeZone(closingDate, DASHBOARD_TIME_ZONE, 'yyyy-MM');
      const current = dealsByClosingDate.get(closeKey) ?? { dealsClosed: 0, revenueGeneratedCents: 0 };
      current.dealsClosed += 1;
      current.revenueGeneratedCents += expectedCents;
      dealsByClosingDate.set(closeKey, current);
    }
  });
  paymentsByNetwork.forEach((payment) => {
    if (!isRevenueEligiblePayment(payment) || payment.status !== 'paid') return;
    const receivedDate = resolvePaymentReceivedDate(payment);
    if (!receivedDate) return;
    const receivedCents = payment.receivedAmountCents ?? 0;
    const receivedKey = formatInTimeZone(receivedDate, DASHBOARD_TIME_ZONE, 'yyyy-MM');
    revenueReceivedByMonth.set(receivedKey, (revenueReceivedByMonth.get(receivedKey) ?? 0) + receivedCents);
  });

  // Close Rate: cohort-based (deals from referrals anchored in month X / referrals in month X)
  // Count closed, payment sent, and paid deals for a consistent closed-deal definition.
  const dealsFromCohort = new Map<string, number>();
  referralCohortPayments.forEach((payment) => {
    if (!isClosedDealEligible(payment)) return;

    const cohortAnchor = getReferralTimeframeAnchor(payment.referral);
    if (!cohortAnchor) return;

    const key = formatInTimeZone(cohortAnchor, DASHBOARD_TIME_ZONE, 'yyyy-MM');
    const referralIds = referralIdsByMonth.get(key);
    if (!referralIds?.has(payment.referral._id.toString())) return;

    dealsFromCohort.set(key, (dealsFromCohort.get(key) ?? 0) + 1);
  });

  const timeframeBuckets = buildTimeframeBuckets(context.timeframe);
  const referralTimeframeMap = new Map<
    string,
    { total: number; transfers: number }
  >();
  filteredReferrals.forEach((referral) => {
    const cohortAnchor = getReferralTimeframeAnchor(referral);
    if (!cohortAnchor) return;
    const key = getTimeframeBucketKey(cohortAnchor, context.timeframe);
    const current = referralTimeframeMap.get(key) ?? { total: 0, transfers: 0 };
    current.total += 1;
    if (referral.origin === 'admin' && referral.lender) {
      current.transfers += 1;
    }
    referralTimeframeMap.set(key, current);
  });

  const dealTimeframeMap = new Map<string, { dealsClosed: number; revenueReceivedCents: number }>();
  const generatedByTimeframe = new Map<string, { dealsClosed: number; revenueGeneratedCents: number }>();
  // Both closed-deal series use the closing-date list so a deal paid this
  // period but closed earlier cannot land in this period's bucket.
  dealsClosedInTimeframe.forEach((payment) => {
    const closingDate = resolveClosingDate(payment);
    if (!closingDate) return;
    const key = getTimeframeBucketKey(closingDate, context.timeframe);
    const expectedCents = Math.max(payment.expectedAmountCents ?? 0, 0);

    const closed = dealTimeframeMap.get(key) ?? { dealsClosed: 0, revenueReceivedCents: 0 };
    closed.dealsClosed += 1;
    dealTimeframeMap.set(key, closed);

    const generated = generatedByTimeframe.get(key) ?? { dealsClosed: 0, revenueGeneratedCents: 0 };
    generated.dealsClosed += 1;
    generated.revenueGeneratedCents += expectedCents;
    generatedByTimeframe.set(key, generated);
  });
  paidRevenueEligiblePaymentsInTimeframe.forEach((payment) => {
    const receivedDate = resolvePaymentReceivedDate(payment);
    if (!receivedDate) return;
    const receivedCents = payment.receivedAmountCents ?? 0;
    const key = getTimeframeBucketKey(new Date(receivedDate), context.timeframe);
    const current = dealTimeframeMap.get(key) ?? { dealsClosed: 0, revenueReceivedCents: 0 };
    current.revenueReceivedCents += receivedCents;
    dealTimeframeMap.set(key, current);
  });

  // Always show close-rate trends by the month the referral was received.
  // The selected date window still bounds both sides of each month's cohort.
  const cohortTimeframe: TimeframeInfo = {
    ...timeframe,
    key: 'year',
    start: timeframe.start ?? zonedTimeToUtc(earliestMonth, DASHBOARD_TIME_ZONE),
    end: timeframe.end ?? new Date()
  };
  const cohortReferralsByMonth = new Map<string, number>();
  filteredReferrals.forEach((referral) => {
    const anchor = getReferralTimeframeAnchor(referral);
    if (!anchor) return;
    const key = getTimeframeBucketKey(anchor, cohortTimeframe);
    cohortReferralsByMonth.set(key, (cohortReferralsByMonth.get(key) ?? 0) + 1);
  });
  const cohortClosedByMonth = new Map<string, number>();
  channelCohortClosedDeals.forEach((payment) => {
    const cohortAnchor = getReferralTimeframeAnchor(payment.referral);
    if (!cohortAnchor) return;
    const key = getTimeframeBucketKey(cohortAnchor, cohortTimeframe);
    cohortClosedByMonth.set(key, (cohortClosedByMonth.get(key) ?? 0) + 1);
  });
  const closeRateTrend = buildTimeframeBuckets(cohortTimeframe).map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    value: Number(computeCohortCloseRate(
      cohortClosedByMonth.get(bucket.key) ?? 0,
      cohortReferralsByMonth.get(bucket.key) ?? 0
    ).toFixed(1))
  }));

  const mainTrends = timeframeBuckets.map((bucket) => {
    const referralStats = referralTimeframeMap.get(bucket.key) ?? { total: 0, transfers: 0 };
    const dealStats = dealTimeframeMap.get(bucket.key) ?? { dealsClosed: 0, revenueReceivedCents: 0 };
    const generatedStats = generatedByTimeframe.get(bucket.key) ?? { dealsClosed: 0, revenueGeneratedCents: 0 };
    return {
      key: bucket.key,
      label: bucket.label,
      totalReferrals: referralStats.total,
      mcTransfers: referralStats.transfers,
      dealsClosed: dealStats.dealsClosed,
      revenueReceivedCents: dealStats.revenueReceivedCents,
      revenueGeneratedCents: generatedStats.revenueGeneratedCents
    };
  });

  const preApprovalMap = new Map<
    string,
    { preApprovals: number; ahaPreApprovals: number; ahaOosPreApprovals: number; updatedAt: Date }
  >();
  preApprovalMetrics.forEach((metric) => {
    const key = `${metric.month.getFullYear()}-${String(metric.month.getMonth() + 1).padStart(2, '0')}`;
    preApprovalMap.set(key, {
      preApprovals: metric.preApprovals,
      ahaPreApprovals: metric.ahaPreApprovals ?? 0,
      ahaOosPreApprovals: metric.ahaOosPreApprovals ?? 0,
      updatedAt: metric.updatedAt
    });
  });

  const monthlyReferrals = monthBuckets.map((bucket) => {
    const referralStats =
      referralMonthlyMap.get(bucket.key) ?? { total: 0, transfers: 0, ahaReferrals: 0, ahaOosReferrals: 0 };
    const closingStats = dealsByClosingDate.get(bucket.key) ?? { dealsClosed: 0, revenueGeneratedCents: 0 };
    const revenueReceivedCents = revenueReceivedByMonth.get(bucket.key) ?? 0;
    const cohortDeals = dealsFromCohort.get(bucket.key) ?? 0;
    const preApprovalStats =
      preApprovalMap.get(bucket.key) ?? { preApprovals: 0, ahaPreApprovals: 0, ahaOosPreApprovals: 0, updatedAt: undefined };
    const monthlyCloseRate = computeCohortCloseRate(cohortDeals, referralStats.total);
    const totalPreApprovals = preApprovalStats.preApprovals > 0
      ? preApprovalStats.preApprovals
      : preApprovalStats.ahaPreApprovals + preApprovalStats.ahaOosPreApprovals;

    const conversionRate =
      totalPreApprovals > 0 ? Number(((referralStats.total / totalPreApprovals) * 100).toFixed(1)) : 0;

    const ahaConversionRate =
      preApprovalStats.ahaPreApprovals > 0
        ? Number(((referralStats.ahaReferrals / preApprovalStats.ahaPreApprovals) * 100).toFixed(1))
        : 0;

    const ahaOosConversionRate =
      preApprovalStats.ahaOosPreApprovals > 0
        ? Number(((referralStats.ahaOosReferrals / preApprovalStats.ahaOosPreApprovals) * 100).toFixed(1))
        : 0;

    return {
      monthKey: bucket.key,
      label: bucket.label,
      totalReferrals: referralStats.total,
      mcTransfers: referralStats.transfers,
      ahaReferrals: referralStats.ahaReferrals,
      ahaOosReferrals: referralStats.ahaOosReferrals,
      dealsClosed: closingStats.dealsClosed,
      revenueGeneratedCents: closingStats.revenueGeneratedCents,
      revenueReceivedCents,
      closeRate: Number(monthlyCloseRate.toFixed(1)),
      preApprovals: preApprovalStats.preApprovals,
      ahaPreApprovals: preApprovalStats.ahaPreApprovals,
      ahaOosPreApprovals: preApprovalStats.ahaOosPreApprovals,
      conversionRate,
      conversionRateAha: ahaConversionRate,
      conversionRateAhaOos: ahaOosConversionRate,
      preApprovalsUpdatedAt: preApprovalStats.updatedAt
    };
  });

  // Generated (closed) is the same closing-date population as Deals closed,
  // so the dollar amount, the popup, and the card cannot diverge.
  const dealsGeneratedInTimeframe = dealsClosedInTimeframe;

  const dealsClosedForSummary = dealsClosedInTimeframe.length;

  const generatedRevenueCentsForSummary = dealsClosedInTimeframe.reduce(
    (sum, payment) => sum + Math.max(payment.expectedAmountCents ?? 0, 0),
    0
  );
  const revenueEligibleClosedDeals = dealsClosedInTimeframe.filter(isRevenueEligiblePayment);
  const reportRevenue = {
    generatedCents: revenueEligibleClosedDeals.reduce(
      (sum, payment) => sum + Math.max(payment.expectedAmountCents ?? 0, 0), 0
    ),
    receivedCents: realizedRevenueCents,
    outstandingCents: revenueEligibleClosedDeals.reduce(
      (sum, payment) => sum + Math.max((payment.expectedAmountCents ?? 0) - (payment.receivedAmountCents ?? 0), 0), 0
    )
  };

  const closedInTimeframe = (payment: AggregatedPayment) =>
    isDealClosedInWindow(dealClosingDateInput(payment), timeframeStart, timeframeEnd);

  // Pipeline-health attach rates honor the dashboard network filter (ALL / AHA /
  // AHA_OOS) by sourcing from paymentsByNetwork rather than the network-agnostic
  // paymentsWithMetric list.
  const attachClosedDeals = paymentsByNetwork.filter((payment) => CLOSED_DEAL_STATUSES.has(payment.status));
  const attachClosedDealsInTimeframe = attachClosedDeals.filter((payment) => closedInTimeframe(payment));

  // AFC attach rate (buy-side) counts every closed buy-side deal as AFC-eligible,
  // regardless of the referral org, so the denominator is all closed buy-side deals.
  const afcRelevant = attachClosedDealsInTimeframe.filter(
    (payment) => {
      const dealSide = resolveDealSideForMetrics(
        payment.side,
        payment.referral?.dealSide,
        payment.referral?.clientType ?? null
      );
      return dealSide === 'buy';
    }
  );
  const afcAttachment = summarizeAttachRate(afcRelevant.map((payment) => payment.usedAfc));
  const afcDealsLost = afcAttachment.outsideDeals;
  const afcAttachRate = afcAttachment.rate ?? 0;

  const ahaRelevant = attachClosedDealsInTimeframe.filter((payment) => {
    const designation = getPaymentNetworkDesignation(payment);
    return designation === 'AHA';
  });
  const ahaAttachment = summarizeAttachRate(ahaRelevant.map((payment) => payment.usedAssignedAgent));
  const ahaDealsLost = ahaAttachment.outsideDeals;
  const ahaAttachRate = ahaAttachment.rate ?? 0;

  const ahaOosRelevant = attachClosedDealsInTimeframe.filter((payment) => {
    const designation = getPaymentNetworkDesignation(payment);
    return designation === 'AHA_OOS';
  });
  const ahaOosAttachment = summarizeAttachRate(ahaOosRelevant.map((payment) => payment.usedAssignedAgent));
  const ahaOosDealsLost = ahaOosAttachment.outsideDeals;
  const ahaOosAttachRate = ahaOosAttachment.rate ?? 0;
  const agitRelevant = attachClosedDealsInTimeframe.filter((payment) => getPaymentNetworkDesignation(payment) === 'AGIT');
  const attachRates = {
    afc: afcAttachment,
    aha: ahaAttachment,
    ahaOos: ahaOosAttachment,
    agit: summarizeAttachRate(agitRelevant.map((payment) => payment.usedAssignedAgent))
  };

  // Build referral-to-borrower map for lost deal lists
  const referralBorrowerMap = new Map<string, string>();
  referrals.forEach((referral) => {
    referralBorrowerMap.set(referral._id.toString(), referral.borrower?.name ?? 'Unknown');
  });

  const serializeLostDeal = (payment: AggregatedPayment) => {
    const refId = payment.referral._id.toString();
    const agentId = getPaymentAgentId(payment);
    const mcId = payment.referral?.lender?.toString() ?? null;
    return {
      id: payment._id.toString(),
      referralId: refId,
      borrowerName: referralBorrowerMap.get(refId) ?? 'Unknown',
      agentName: agentId ? (agentNameMap.get(agentId) ?? 'Unknown') : null,
      mcName: mcId ? (lenderNameMap.get(mcId) ?? 'Unknown') : null,
      status: payment.status,
      expectedAmountCents: payment.expectedAmountCents ?? 0,
    };
  };

  const afcDealsLostList = afcRelevant
    .filter((payment) => payment.usedAfc === false)
    .map(serializeLostDeal);

  const ahaDealsLostList = ahaRelevant
    .filter((payment) => payment.usedAssignedAgent === false)
    .map(serializeLostDeal);

  const ahaOosDealsLostList = ahaOosRelevant
    .filter((payment) => payment.usedAssignedAgent === false)
    .map(serializeLostDeal);

  const serializePendingClosing = (payment: AggregatedPayment) => {
    const refId = payment.referral._id.toString();
    const agentId = getPaymentAgentId(payment);
    const mcId = payment.referral?.lender?.toString() ?? null;
    return {
      id: payment._id.toString(),
      referralId: refId,
      borrowerName: referralBorrowerMap.get(refId) ?? 'Unknown',
      agentName: agentId ? (agentNameMap.get(agentId) ?? 'Unknown') : null,
      mcName: mcId ? (lenderNameMap.get(mcId) ?? 'Unknown') : null,
      status: payment.status,
      closingDate: payment.closingDate ? new Date(payment.closingDate).toISOString() : null,
      expectedAmountCents: payment.expectedAmountCents ?? 0,
    };
  };

  const sortByClosingDateAsc = <T extends { closingDate: string | null }>(list: T[]): T[] =>
    [...list].sort((a, b) => {
      if (!a.closingDate && !b.closingDate) return 0;
      if (!a.closingDate) return 1;
      if (!b.closingDate) return -1;
      return a.closingDate.localeCompare(b.closingDate);
    });

  const pendingClosingsList = sortByClosingDateAsc(
    pendingClosings.map(serializePendingClosing)
  );
  const pendingClosingsThisMonthList = sortByClosingDateAsc(
    pendingClosingsThisMonth.map(serializePendingClosing)
  );
  const pendingClosingsNextMonthList = sortByClosingDateAsc(
    pendingClosingsNextMonth.map(serializePendingClosing)
  );

  const expectedRevenueFromPendingClosingsCents = pendingClosings.reduce(
    (sum, payment) => sum + (payment.expectedAmountCents ?? 0),
    0
  );

  const serializeClosedDeal = (
    payment: AggregatedPayment,
    extras?: { daysClosedToPaid?: number | null }
  ) => {
    const refId = payment.referral._id.toString();
    const agentId = getPaymentAgentId(payment);
    const mcId = payment.referral?.lender?.toString() ?? null;
    const expectedAmountCents = payment.expectedAmountCents ?? 0;
    const receivedAmountCents = payment.receivedAmountCents ?? 0;
    return {
      id: payment._id.toString(),
      referralId: refId,
      borrowerName: referralBorrowerMap.get(refId) ?? 'Unknown',
      agentName: agentId ? (agentNameMap.get(agentId) ?? 'Unknown') : null,
      mcName: mcId ? (lenderNameMap.get(mcId) ?? 'Unknown') : null,
      status: payment.status,
      closingDate: payment.closingDate ? new Date(payment.closingDate).toISOString() : null,
      underContractDate: payment.underContractDate
        ? new Date(payment.underContractDate).toISOString()
        : null,
      paidDate: payment.paidDate ? new Date(payment.paidDate).toISOString() : null,
      expectedAmountCents,
      receivedAmountCents,
      outstandingAmountCents: Math.max(expectedAmountCents - receivedAmountCents, 0),
      daysClosedToPaid: extras?.daysClosedToPaid ?? null,
    };
  };

  const sortByClosingDateDesc = <T extends { closingDate: string | null }>(list: T[]): T[] =>
    [...list].sort((a, b) => {
      if (!a.closingDate && !b.closingDate) return 0;
      if (!a.closingDate) return 1;
      if (!b.closingDate) return -1;
      return b.closingDate.localeCompare(a.closingDate);
    });

  const sortByPaidDateDesc = <T extends { paidDate: string | null }>(list: T[]): T[] =>
    [...list].sort((a, b) => {
      if (!a.paidDate && !b.paidDate) return 0;
      if (!a.paidDate) return 1;
      if (!b.paidDate) return -1;
      return b.paidDate.localeCompare(a.paidDate);
    });

  const generatedRevenueList = sortByClosingDateDesc(
    dealsGeneratedInTimeframe.map((payment) => serializeClosedDeal(payment))
  );

  const dealsClosedList = sortByClosingDateDesc(
    dealsClosedInTimeframe.map((payment) => serializeClosedDeal(payment))
  );

  const closedNotPaidPayments = revenueEligiblePayments.filter((payment) =>
    hasOutstandingBalance(payment)
  );
  const closedNotPaidList = sortByClosingDateDesc(
    closedNotPaidPayments.map((payment) => serializeClosedDeal(payment))
  );

  const averageDaysClosedToPaidList = sortByPaidDateDesc(
    paidPaymentsWithDays.map((entry) =>
      serializeClosedDeal(entry.payment, { daysClosedToPaid: entry.days })
    )
  );

  const attachRateDebug = (() => {
    if (!attachDebugEnabled) return undefined;

    const designationCounts = attachClosedDealsInTimeframe.reduce(
      (acc, payment) => {
        const designation = getAgentDesignation(payment);
        if (designation === 'AHA') acc.aha += 1;
        else if (designation === 'AHA_OOS') acc.ahaOos += 1;
        else if (designation === 'AGIT') acc.agit += 1;
        else acc.unmapped += 1;
        return acc;
      },
      { aha: 0, ahaOos: 0, agit: 0, unmapped: 0 }
    );

    const inspectedDeal =
      attachDebugDealId != null
        ? paymentsWithMetric.find((payment) => payment._id.toString() === attachDebugDealId)
        : null;

    const inspectedDealDebug = inspectedDeal
      ? (() => {
          const designation = getAgentDesignation(inspectedDeal);
          const closingDate = resolveClosingDate(inspectedDeal);
          const inTimeframe = closedInTimeframe(inspectedDeal);
          const isClosedDealStatus = CLOSED_DEAL_STATUSES.has(inspectedDeal.status);
          const isAfcEligible =
            isClosedDealStatus &&
            inTimeframe &&
            isAfcEligibleDeal(
              inspectedDeal.referral?.org ?? null,
              resolveDealSideForMetrics(
                inspectedDeal.side,
                inspectedDeal.referral?.dealSide,
                inspectedDeal.referral?.clientType ?? null
              )
            );
          const isAhaEligible =
            isClosedDealStatus &&
            inTimeframe &&
            designation === 'AHA';
          const isAhaOosEligible =
            isClosedDealStatus &&
            inTimeframe &&
            designation === 'AHA_OOS';
          return {
            id: inspectedDeal._id.toString(),
            status: inspectedDeal.status,
            referralOrg: inspectedDeal.referral?.org ?? null,
            usedAfc: Boolean(inspectedDeal.usedAfc),
            usedAssignedAgent: Boolean(inspectedDeal.usedAssignedAgent),
            agentAttribution: inspectedDeal.agentAttribution ?? null,
            designation,
            closingDate: closingDate?.toISOString() ?? null,
            metricDate: (inspectedDeal.metricDate ?? resolveMetricDate(inspectedDeal)).toISOString(),
            inTimeframe,
            isClosedDealStatus,
            isAfcEligible,
            isAhaEligible,
            isAhaOosEligible
          };
        })()
      : null;

    return {
      networkFilter: serializeNetworkList(Array.from(context.networkFilter ?? [])),
      timeframe: {
        start: timeframeStart?.toISOString() ?? null,
        end: timeframeEnd?.toISOString() ?? null
      },
      sourceCounts: {
        paymentsWithMetric: paymentsWithMetric.length,
        closedDealStatuses: attachClosedDeals.length,
        closedDealStatusesInTimeframe: attachClosedDealsInTimeframe.length
      },
      designationCounts,
      afc: {
        eligible: afcRelevant.length,
        attached: afcRelevant.filter((payment) => Boolean(payment.usedAfc)).length,
        lost: afcDealsLost
      },
      aha: {
        eligible: ahaRelevant.length,
        attached: ahaAttachment.attachedDeals,
        lost: ahaDealsLost
      },
      ahaOos: {
        eligible: ahaOosRelevant.length,
        attached: ahaOosAttachment.attachedDeals,
        lost: ahaOosDealsLost
      },
      inspectedDeal: inspectedDealDebug
    };
  })();

  // MC Leaderboard: Build leaderboard from referral counts by MC
  // Sorts by referral count descending and returns top 10
  const buildMcRequestLeaderboard = (sourceMap: Map<string, number>) =>
    Array.from(sourceMap.entries())
      .map(([key, value]) => ({
        id: key,
        name: key === 'unassigned' ? 'Unassigned MC' : lenderNameMap.get(key) ?? 'Unknown MC',
        referrals: value
      }))
      .filter((entry) => isMcIncludedInLeaderboards(entry.id))
      .sort((a, b) => b.referrals - a.referrals)
      .slice(0, 10);

  // MC Revenue tracking
  // Revenue map tracks: realized revenue, expected revenue, closed deals, and total referrals per MC
  const mcRevenueMap = new Map<string, { revenue: number; expected: number; closed: number; totalReferrals: number }>();

  const referralByMcMap = new Map<string, number>();
  const referralByMcAhaMap = new Map<string, number>();
  const referralByMcAhaOosMap = new Map<string, number>();
  // Trend buckets must use the same cohort anchor (min of referralDate /
  // createdAt) as timeframe membership, or back-dated imports show up in the
  // totals but chart in the wrong bucket.
  const allReferralDates: Date[] = [];
  const ahaReferralDates: Date[] = [];
  const ahaOosReferralDates: Date[] = [];
  filteredReferrals.forEach((referral) => {
    const key = referral.lender ? referral.lender.toString() : 'unassigned';
    referralByMcMap.set(key, (referralByMcMap.get(key) ?? 0) + 1);

    const trendAnchor = getReferralTimeframeAnchor(referral) ?? referral.createdAt;
    allReferralDates.push(trendAnchor);

    const designation = getReferralDesignation(referral);
    if (designation === 'AHA') {
      referralByMcAhaMap.set(key, (referralByMcAhaMap.get(key) ?? 0) + 1);
      ahaReferralDates.push(trendAnchor);
    } else if (designation === 'AHA_OOS') {
      referralByMcAhaOosMap.set(key, (referralByMcAhaOosMap.get(key) ?? 0) + 1);
      ahaOosReferralDates.push(trendAnchor);
    }
  });

  const mcRequestTrend = {
    all: groupTrendByTimeframe(allReferralDates, timeframe),
    aha: groupTrendByTimeframe(ahaReferralDates, timeframe),
    ahaOos: groupTrendByTimeframe(ahaOosReferralDates, timeframe)
  };

  const referralsTrend = groupTrendByTimeframe(allReferralDates, timeframe);

  // MC KPIs are buy-side only: sell-side payment rows (Seller referrals or the
  // sell side of a Both referral) must not enter MC payment aggregations.
  const isSellSideMetricsPayment = (payment: AggregatedPayment): boolean =>
    resolveDealSideForMetrics(
      payment.side ?? null,
      payment.referral?.dealSide ?? null,
      payment.referral?.clientType ?? null
    ) === 'sell';

  // Aggregate MC metrics from payments
  // Excludes deals attributed to outside agents from revenue calculations.
  // Close-rate leaderboards are computed below from cohort-matched deals.
  filteredPaymentsByNetwork.forEach((payment) => {
    if (isSellSideMetricsPayment(payment)) return;
    const key = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    const current = mcRevenueMap.get(key) ?? { revenue: 0, expected: 0, closed: 0, totalReferrals: referralByMcMap.get(key) ?? 0 };
    // C-9/C-20: MC revenue must use the same eligibility filter as Main
    // (excludes outside-agent attributions AND Glenn Beck referrals).
    const revenueEligible = isRevenueEligiblePayment(payment);
    if (revenueEligible) {
      current.expected += calculateOutstandingExpected(payment);
    }
    if (revenueEligible && CLOSED_DEAL_STATUSES.has(payment.status)) {
      current.closed += 1;
    }
    current.totalReferrals = referralByMcMap.get(key) ?? current.totalReferrals;
    mcRevenueMap.set(key, current);
  });
  // MC realized revenue must match Main/agent semantics: only `paid` payments
  // whose received date lands in the timeframe count as revenue.
  paidRevenueEligiblePaymentsInTimeframe.forEach((payment) => {
    if (isSellSideMetricsPayment(payment)) return;
    const key = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    const current = mcRevenueMap.get(key) ?? { revenue: 0, expected: 0, closed: 0, totalReferrals: referralByMcMap.get(key) ?? 0 };
    current.revenue += payment.receivedAmountCents ?? 0;
    mcRevenueMap.set(key, current);
  });

  // Close-rate leaderboards must use the same cohort semantics as Main close rate:
  // referrals created in timeframe (denominator) and those same referrals that reached closed-like statuses (numerator).
  const cohortClosedByMcMap = new Map<string, number>();
  const cohortClosedByAgentMap = new Map<string, number>();
  // M-17: cohort-aligned revenue per MC — revenue from payments whose referral
  // was created in the current timeframe, so revenuePerReferral's numerator
  // and denominator share the same cohort.
  const cohortRevenueByMcMap = new Map<string, number>();
  // Close rate numerators must count unique referrals, not payments: a `Both`
  // referral with buy + sell closed payments would otherwise count twice
  // against a referral-count denominator (rates could exceed 100%).
  const cohortClosedReferralsByMc = new Set<string>();
  const cohortClosedReferralsByAgent = new Set<string>();
  dealsClosedForCloseRate.forEach((payment) => {
    const referralId = payment.referral._id.toString();
    const mcKey = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    const mcDedupeKey = `${mcKey}:${referralId}`;
    if (!cohortClosedReferralsByMc.has(mcDedupeKey)) {
      cohortClosedReferralsByMc.add(mcDedupeKey);
      cohortClosedByMcMap.set(mcKey, (cohortClosedByMcMap.get(mcKey) ?? 0) + 1);
    }

    const agentKey = payment.referral?.assignedAgent ? payment.referral.assignedAgent.toString() : 'unassigned';
    const agentDedupeKey = `${agentKey}:${referralId}`;
    if (!cohortClosedReferralsByAgent.has(agentDedupeKey)) {
      cohortClosedReferralsByAgent.add(agentDedupeKey);
      cohortClosedByAgentMap.set(agentKey, (cohortClosedByAgentMap.get(agentKey) ?? 0) + 1);
    }

    // Cohort revenue: only money actually received (paid) counts, matching the
    // MC leaderboard revenue semantics; sell-side rows are excluded from MC KPIs.
    if (
      isRevenueEligiblePayment(payment) &&
      payment.status === 'paid' &&
      !isSellSideMetricsPayment(payment)
    ) {
      const revenue = payment.receivedAmountCents ?? 0;
      if (revenue > 0) {
        cohortRevenueByMcMap.set(mcKey, (cohortRevenueByMcMap.get(mcKey) ?? 0) + revenue);
      }
    }
  });

  const mcTotalClosedDealsMap = new Map<string, number>();
  const mcOutsideLenderLossMap = new Map<string, number>();
  // MC composite KEY metrics: closed buy-side deals with/without AFC / assigned agent.
  const mcDealsWithAfcMap = new Map<string, number>();
  const cohortAfcClosedByMc = new Map<string, number>();
  referralCohortPayments.forEach((payment) => {
    if (!CLOSED_DEAL_STATUSES.has(payment.status) || payment.usedAfc !== true ||
      isSellSideMetricsPayment(payment) || !filteredReferralIds.has(payment.referral._id.toString())) return;
    const key = payment.referral.lender?.toString() ?? 'unassigned';
    cohortAfcClosedByMc.set(key, (cohortAfcClosedByMc.get(key) ?? 0) + 1);
  });
  const mcDealsWithoutAfcMap = new Map<string, number>();
  const mcDealsWithoutAssignedAgentMap = new Map<string, number>();
  // MC Close Effectiveness card: share of an MC's closed deals that kept AFC even
  // though the assigned agent was not used, over every closed deal for that MC.
  const mcAfcOnlyClosesMap = new Map<string, number>();
  const mcAllBuySideClosesMap = new Map<string, number>();
  // C-10: MC close-rate leaderboards must use `isClosedDealEligible` so that
  // outside-agent / non-assigned-agent payments don't inflate denominators.
  // MC KPIs are buy-side only, so sell-side rows are excluded up front.
  const buySideClosedDealsInTimeframe = allClosedDealsInTimeframe.filter(
    (payment) => !isSellSideMetricsPayment(payment)
  );
  const eligibleClosedDealsInTimeframe = buySideClosedDealsInTimeframe.filter((payment) =>
    isClosedDealEligible(payment)
  );
  buySideClosedDealsInTimeframe.forEach((payment) => {
    // Close Effectiveness card denominator is every buy-side closed deal for the MC,
    // regardless of agent/lender flags. The numerator is closes that kept AFC but
    // did not use the assigned agent.
    const denomKey = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    mcAllBuySideClosesMap.set(denomKey, (mcAllBuySideClosesMap.get(denomKey) ?? 0) + 1);
    if (payment.usedAfc === true && payment.usedAssignedAgent === false) {
      mcAfcOnlyClosesMap.set(denomKey, (mcAfcOnlyClosesMap.get(denomKey) ?? 0) + 1);
    }
    if (payment.usedAfc === true) {
      mcDealsWithAfcMap.set(denomKey, (mcDealsWithAfcMap.get(denomKey) ?? 0) + 1);
    }
    if (payment.usedAfc !== true) {
      mcDealsWithoutAfcMap.set(denomKey, (mcDealsWithoutAfcMap.get(denomKey) ?? 0) + 1);
    }
    // Explicit false only — outside-agent / unknown flags are ignored (not
    // counted as "without assigned agent").
    if (payment.agentAttribution === 'OUTSIDE_AGENT') return;
    if (payment.usedAssignedAgent === false) {
      mcDealsWithoutAssignedAgentMap.set(
        denomKey,
        (mcDealsWithoutAssignedAgentMap.get(denomKey) ?? 0) + 1
      );
    }
  });
  eligibleClosedDealsInTimeframe.forEach((payment) => {
    const mcKey = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    mcTotalClosedDealsMap.set(mcKey, (mcTotalClosedDealsMap.get(mcKey) ?? 0) + 1);
    if (payment.usedAssignedAgent === true && payment.usedAfc === false) {
      mcOutsideLenderLossMap.set(mcKey, (mcOutsideLenderLossMap.get(mcKey) ?? 0) + 1);
    }
  });
  const allClosedDealsForAfcRisk = paymentsByNetwork.filter((payment) => {
    if (!CLOSED_DEAL_STATUSES.has(payment.status)) return false;
    const dealSide = resolveDealSideForMetrics(
      payment.side ?? null,
      payment.referral?.dealSide ?? null,
      payment.referral?.clientType ?? null
    );
    return isAfcEligibleDeal(payment.referral?.org ?? null, dealSide);
  });
  const mcTotalClosedDealsForAfcRiskMap = new Map<string, number>();
  const mcOutsideLenderLossForAfcRiskMap = new Map<string, number>();
  const mcAssignedAgentOutsideLenderLossForAfcRiskMap = new Map<string, number>();
  const agentAssignedAgentClosedDealsForAfcRiskMap = new Map<string, number>();
  const agentAssignedAgentOutsideLenderLossForAfcRiskMap = new Map<string, number>();
  allClosedDealsForAfcRisk.forEach((payment) => {
    const mcKey = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    mcTotalClosedDealsForAfcRiskMap.set(mcKey, (mcTotalClosedDealsForAfcRiskMap.get(mcKey) ?? 0) + 1);
    if (payment.usedAfc === false) {
      mcOutsideLenderLossForAfcRiskMap.set(mcKey, (mcOutsideLenderLossForAfcRiskMap.get(mcKey) ?? 0) + 1);
    }
    if (payment.usedAssignedAgent === true && payment.usedAfc === false) {
      mcAssignedAgentOutsideLenderLossForAfcRiskMap.set(
        mcKey,
        (mcAssignedAgentOutsideLenderLossForAfcRiskMap.get(mcKey) ?? 0) + 1
      );
    }
    const agentKey = payment.agentId?.toString() ?? payment.referral?.assignedAgent?.toString() ?? null;
    if (agentKey && payment.usedAssignedAgent === true) {
      agentAssignedAgentClosedDealsForAfcRiskMap.set(
        agentKey,
        (agentAssignedAgentClosedDealsForAfcRiskMap.get(agentKey) ?? 0) + 1
      );
      if (payment.usedAfc === false) {
        agentAssignedAgentOutsideLenderLossForAfcRiskMap.set(
          agentKey,
          (agentAssignedAgentOutsideLenderLossForAfcRiskMap.get(agentKey) ?? 0) + 1
        );
      }
    }
  });

  const allPaymentsWithTerminatedByNetwork = [...paymentsByNetwork, ...terminatedByNetwork];
  const contractReferralIds = new Set<string>();
  const contractsList: ReturnType<typeof serializeClosedDeal>[] = [];
  for (const payment of allPaymentsWithTerminatedByNetwork) {
    if (!payment.underContractDate || !isWithinTimeframe(payment.underContractDate)) continue;
    const refId = payment.referral._id.toString();
    if (contractReferralIds.has(refId)) continue;
    contractReferralIds.add(refId);
    contractsList.push(serializeClosedDeal(payment));
  }
  contractsList.sort((a, b) => {
    if (!a.underContractDate && !b.underContractDate) return 0;
    if (!a.underContractDate) return 1;
    if (!b.underContractDate) return -1;
    return b.underContractDate.localeCompare(a.underContractDate);
  });
  const contractsInTimeframe = contractReferralIds.size;

  // MC composite Deals Created: buy-side deals that entered under contract in
  // the timeframe (open, closed, or terminated).
  const mcDealCountMap = new Map<string, number>();
  allPaymentsWithTerminatedByNetwork.forEach((payment) => {
    if (isSellSideMetricsPayment(payment)) return;
    const contractDate = payment.underContractDate ?? payment.metricDate ?? resolveMetricDate(payment);
    if (!isWithinTimeframe(contractDate)) return;
    const mcKey = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    mcDealCountMap.set(mcKey, (mcDealCountMap.get(mcKey) ?? 0) + 1);
  });

  const mcRevenueLeaderboard = Array.from(mcRevenueMap.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned MC' : lenderNameMap.get(key) ?? 'Unknown MC',
      revenueCents: value.revenue,
      expectedRevenueCents: value.expected
    }))
    .filter((entry) => isMcIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 10);

  const mcLeaderboardKeys = new Set<string>([
    ...referralByMcMap.keys(),
    ...mcTotalClosedDealsMap.keys(),
    ...mcAllBuySideClosesMap.keys()
  ]);
  const mcCloseRateLeaderboard = Array.from(mcLeaderboardKeys)
    .map((key) => {
      const totalReferrals = referralByMcMap.get(key) ?? 0;
      const dealsClosed = cohortClosedByMcMap.get(key) ?? 0;
      const totalClosedDeals = mcTotalClosedDealsMap.get(key) ?? 0;
      const outsideLenderLossCount = mcOutsideLenderLossMap.get(key) ?? 0;
      const outsideLenderLossRate = safePercent(outsideLenderLossCount, totalClosedDeals);
      // AFC-only close rate: closed deals that kept AFC but not the assigned agent,
      // over all of the MC's closed deals.
      const assignedAgentCloses = mcAfcOnlyClosesMap.get(key) ?? 0;
      const assignedCloseTotal = mcAllBuySideClosesMap.get(key) ?? 0;
      const assignedAgentCloseRate = safePercent(assignedAgentCloses, assignedCloseTotal);
      return {
        id: key,
        name: key === 'unassigned' ? 'Unassigned MC' : lenderNameMap.get(key) ?? 'Unknown MC',
        closeRate: computeCohortCloseRate(dealsClosed, totalReferrals),
        dealsClosed,
        totalReferrals,
        assignedAgentCloses,
        totalClosedDeals,
        assignedCloseTotal,
        assignedAgentCloseRate,
        outsideLenderLossCount,
        outsideLenderLossRate
      };
    })
    .filter((entry) => isMcIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.closeRate - a.closeRate || b.totalReferrals - a.totalReferrals)
    .slice(0, 10);

  const mcOutsideLenderLossLeaderboard = Array.from(mcLeaderboardKeys)
    .map((key) => {
      const totalClosedDeals = mcTotalClosedDealsMap.get(key) ?? 0;
      const outsideLenderLossCount = mcOutsideLenderLossMap.get(key) ?? 0;
      return {
        id: key,
        name: key === 'unassigned' ? 'Unassigned MC' : lenderNameMap.get(key) ?? 'Unknown MC',
        outsideLenderLossCount,
        totalClosedDeals,
        outsideLenderLossRate: safePercent(outsideLenderLossCount, totalClosedDeals)
      };
    })
    .filter((entry) => isMcIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.outsideLenderLossRate - a.outsideLenderLossRate || b.outsideLenderLossCount - a.outsideLenderLossCount)
    .slice(0, 10);

  const mcRequestLeaderboard = {
    all: buildMcRequestLeaderboard(referralByMcMap),
    aha: buildMcRequestLeaderboard(referralByMcAhaMap),
    ahaOos: buildMcRequestLeaderboard(referralByMcAhaOosMap)
  };

  type McKpiKey =
    | 'afcCloseRate'
    | 'afcContractCloseRate'
    | 'dealsWithoutAfc'
    | 'dealsWithoutAssignedAgent'
    | 'dealCount'
    | 'referralCount'
    | 'totalRevenueGenerated'
    | 'revenuePerReferral'
    | 'closeVelocityMedianDays'
    | 'dealPushbackRate'
    | 'financingTerminationRate'
    | 'npsScore';

  type McRankedEntry = {
    id: string;
    name: string;
    score: number;
    baseScore: number;
    reliabilityFactor: number;
    rank: number;
    qualified: boolean;
    referralCount: number;
    revenueCents: number;
    kpis: {
      label: string;
      key: McKpiKey;
      rawValue: number;
      displayValue: string;
      normalizedScore: number;
      weight: 'critical' | 'high' | 'medium' | 'low';
      neutralFilled: boolean;
    }[];
  };
  type McAfcRiskCallListEntry = {
    rowId: string;
    referralId: string;
    borrowerName: string;
    mcId: string | null;
    mcName: string | null;
    agentId: string | null;
    agentName: string | null;
    status: string;
    loanFileNumber: string | null;
    lastUpdatedAt: string | null;
    daysSinceLastUpdated: number;
    daysInStatus: number;
    usedAfc: boolean | null;
    riskScore: number;
    riskTier: 'high' | 'medium' | 'low';
    reasons: string[];
  };

  type TerminatedReasonKey = NonNullable<AggregatedPayment['terminatedReason']> | 'unknown';

  const MC_MIN_REFERRALS_FOR_RANK = 3;
  const MC_MIN_RELIABILITY_FACTOR = 0.6;
  const MC_KPI_WEIGHTS: Record<McKpiKey, number> = {
    afcCloseRate: 8,
    afcContractCloseRate: 8,
    dealsWithoutAfc: 8,
    dealsWithoutAssignedAgent: 8,
    dealCount: 7,
    referralCount: 6,
    totalRevenueGenerated: 6,
    revenuePerReferral: 2,
    closeVelocityMedianDays: 2,
    dealPushbackRate: 2,
    financingTerminationRate: 2,
    npsScore: 2
  };
  const MC_KPI_TIERS: Record<McKpiKey, 'critical' | 'high' | 'medium' | 'low'> = {
    afcCloseRate: 'critical',
    afcContractCloseRate: 'critical',
    dealsWithoutAfc: 'critical',
    dealsWithoutAssignedAgent: 'critical',
    dealCount: 'critical',
    referralCount: 'critical',
    totalRevenueGenerated: 'critical',
    revenuePerReferral: 'medium',
    closeVelocityMedianDays: 'medium',
    dealPushbackRate: 'medium',
    financingTerminationRate: 'medium',
    npsScore: 'medium'
  };
  const MC_KPI_LABELS: Record<McKpiKey, string> = {
    afcCloseRate: 'AFC Close Rate',
    afcContractCloseRate: 'AFC Contract Close Rate',
    dealsWithoutAfc: 'Closed Deals Without AFC',
    dealsWithoutAssignedAgent: 'Closed Deals Without Assigned Agent',
    dealCount: 'Deals Created',
    referralCount: 'Referral Count',
    totalRevenueGenerated: 'Total Revenue Generated',
    revenuePerReferral: 'Revenue per Referral',
    closeVelocityMedianDays: 'Median Days Pair -> Close',
    dealPushbackRate: 'Deals Pushed Back Rate',
    financingTerminationRate: 'Financing Terminations',
    npsScore: 'NPS Score'
  };
  const MC_KPI_ORDER: McKpiKey[] = [
    'afcCloseRate',
    'afcContractCloseRate',
    'dealsWithoutAfc',
    'dealsWithoutAssignedAgent',
    'dealCount',
    'referralCount',
    'totalRevenueGenerated',
    'revenuePerReferral',
    'closeVelocityMedianDays',
    'dealPushbackRate',
    'financingTerminationRate',
    'npsScore'
  ];

  const mcVelocityDaysMap = new Map<string, number[]>();
  const mcPushbackStatsMap = new Map<
    string,
    { dealsWithPushback: number; totalPushbackEvents: number; totalPushedBackDays: number }
  >();
  const mcEligibleDealsForPushbackRateMap = new Map<string, number>();
  let mcDistinctDealsPushedBack = 0;
  let mcTotalPushbackEvents = 0;
  let mcTotalPushbackDays = 0;
  // M-15: track events that actually contributed measured days so the
  // avg-days-per-event denominator excludes legacy count-only events that
  // have no pushedBackDays.
  let mcTotalPushbackEventsWithDays = 0;
  let mcEligibleDealsForPushbackInScope = 0;

  // Closed-only pass: close velocity only makes sense once a deal has actually
  // closed. Bucket by closing date in the timeframe — using `updatedAt` here
  // let years-old deals with a recent touch skew the medians.
  buySideClosedDealsInTimeframe.forEach((payment) => {
    const key = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    const pairedAtRaw = payment.referral?.sla?.lastPairedAt;
    const closingDate = resolveClosingDate(payment);
    const pairedAt = pairedAtRaw ? new Date(pairedAtRaw) : null;
    // M-13: close-velocity must only include deals that actually used the
    // assigned agent (matches isClosedDealEligible). Outside-agent closings
    // don't represent the MC's velocity and were skewing the median.
    if (
      isClosedDealEligible(payment) &&
      closingDate &&
      pairedAt &&
      !Number.isNaN(closingDate.getTime()) &&
      !Number.isNaN(pairedAt.getTime()) &&
      closingDate >= pairedAt
    ) {
      const days = differenceInCalendarDays(closingDate, pairedAt);
      const values = mcVelocityDaysMap.get(key) ?? [];
      values.push(days);
      mcVelocityDaysMap.set(key, values);
    }
  });

  // Pushback pass: any non-terminated deal whose closing date was moved later counts,
  // whether the deal is still under contract or already closed.
  allDealsInPushbackWindow.forEach((payment) => {
    // MC pushback KPIs are buy-side only, like the rest of the MC leaderboard.
    if (isSellSideMetricsPayment(payment)) return;
    mcEligibleDealsForPushbackInScope += 1;
    const key = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    mcEligibleDealsForPushbackRateMap.set(
      key,
      (mcEligibleDealsForPushbackRateMap.get(key) ?? 0) + 1
    );

    const { events: pushbackEvents, pushedBackDays, eventsWithDays } = resolvePushbackMetricsInTimeframe(
      payment,
      timeframe
    );
    if (pushbackEvents > 0) {
      const current = mcPushbackStatsMap.get(key) ?? {
        dealsWithPushback: 0,
        totalPushbackEvents: 0,
        totalPushedBackDays: 0
      };
      current.dealsWithPushback += 1;
      current.totalPushbackEvents += pushbackEvents;
      current.totalPushedBackDays += pushedBackDays;
      mcPushbackStatsMap.set(key, current);

      mcDistinctDealsPushedBack += 1;
      mcTotalPushbackEvents += pushbackEvents;
      mcTotalPushbackDays += pushedBackDays;
      mcTotalPushbackEventsWithDays += eventsWithDays;
    }
  });

  const mcTerminatedMap = new Map<
    string,
    {
      total: number;
      reasons: Record<TerminatedReasonKey, number>;
    }
  >();
  // Financing termination rate pairs terminations with closes as "outcome
  // events in the window": anchor terminations on updatedAt (when the status
  // flipped to terminated) rather than metricDate (invoice/paid dates predate
  // the termination), matching the closing-date anchoring of mcTotalClosedDealsMap.
  terminatedByNetwork.forEach((payment) => {
    if (!isWithinTimeframe(payment.updatedAt)) return;
    if (isSellSideMetricsPayment(payment)) return;
    const key = payment.referral?.lender ? payment.referral.lender.toString() : 'unassigned';
    const reason = payment.terminatedReason ?? 'unknown';
    const current = mcTerminatedMap.get(key) ?? {
      total: 0,
      reasons: { financing: 0, appraisal: 0, inspection: 0, changed_mind: 0, unknown: 0 }
    };
    current.total += 1;
    current.reasons[reason] += 1;
    mcTerminatedMap.set(key, current);
  });

  const buildSourceNetworkKey = (source: string, designation: NetworkDesignation | null): string =>
    `${source || 'Unknown'}::${designation ?? 'Unpaired'}`;
  const sourceNetworkTotalsForAfcRisk = new Map<string, number>();
  const sourceNetworkAfcAttachedForAfcRisk = new Map<string, number>();
  allClosedDealsForAfcRisk.forEach((payment) => {
    const source = String(payment.referral?.source ?? 'Unknown');
    const key = buildSourceNetworkKey(source, getAgentDesignation(payment));
    sourceNetworkTotalsForAfcRisk.set(key, (sourceNetworkTotalsForAfcRisk.get(key) ?? 0) + 1);
    if (payment.usedAfc === true) {
      sourceNetworkAfcAttachedForAfcRisk.set(key, (sourceNetworkAfcAttachedForAfcRisk.get(key) ?? 0) + 1);
    }
  });
  const sourceNetworkAttachRateForAfcRiskMap = new Map<string, number>();
  for (const [key, total] of sourceNetworkTotalsForAfcRisk) {
    sourceNetworkAttachRateForAfcRiskMap.set(
      key,
      total > 0 ? (sourceNetworkAfcAttachedForAfcRisk.get(key) ?? 0) / total : 0
    );
  }
  const baselineAfcAttachRateForRisk =
    allClosedDealsForAfcRisk.length > 0
      ? allClosedDealsForAfcRisk.filter((payment) => payment.usedAfc === true).length / allClosedDealsForAfcRisk.length
      : 1;

  const mcKpiRaw: Record<McKpiKey, Map<string, number>> = {
    afcCloseRate: new Map(),
    afcContractCloseRate: new Map(),
    dealsWithoutAfc: new Map(),
    dealsWithoutAssignedAgent: new Map(),
    dealCount: new Map(),
    referralCount: new Map(),
    totalRevenueGenerated: new Map(),
    revenuePerReferral: new Map(),
    closeVelocityMedianDays: new Map(),
    dealPushbackRate: new Map(),
    financingTerminationRate: new Map(),
    npsScore: new Map()
  };
  const mcKpiDisplayMap: Record<McKpiKey, Map<string, string>> = {
    afcCloseRate: new Map(),
    afcContractCloseRate: new Map(),
    dealsWithoutAfc: new Map(),
    dealsWithoutAssignedAgent: new Map(),
    dealCount: new Map(),
    referralCount: new Map(),
    totalRevenueGenerated: new Map(),
    revenuePerReferral: new Map(),
    closeVelocityMedianDays: new Map(),
    dealPushbackRate: new Map(),
    financingTerminationRate: new Map(),
    npsScore: new Map()
  };

  const mcIdsForRanking = new Set<string>([
    ...referralByMcMap.keys(),
    ...mcRevenueMap.keys(),
    ...mcTotalClosedDealsMap.keys(),
    ...mcDealCountMap.keys(),
    ...mcPushbackStatsMap.keys(),
    ...mcTerminatedMap.keys()
  ]);
  mcIdsForRanking.delete('unassigned');
  for (const id of excludedMcIds) {
    mcIdsForRanking.delete(id);
  }

  for (const id of mcIdsForRanking) {
    const referralsForMc = referralByMcMap.get(id) ?? 0;
    const mcRevenue = mcRevenueMap.get(id) ?? { revenue: 0, expected: 0, closed: 0, totalReferrals: 0 };
    const realizedRevenue = mcRevenue.revenue;
    const dealCount = mcDealCountMap.get(id) ?? 0;
    const closedDealsWithAfc = mcDealsWithAfcMap.get(id) ?? 0;
    const dealsWithoutAfc = mcDealsWithoutAfcMap.get(id) ?? 0;
    const dealsWithoutAssignedAgent = mcDealsWithoutAssignedAgentMap.get(id) ?? 0;

    // Referral conversion follows the received cohort; closing-volume metrics
    // continue using closedDealsWithAfc from the closing-date window.
    if (referralsForMc > 0) {
      const cohortAfcClosings = cohortAfcClosedByMc.get(id) ?? 0;
      const afcCloseRate = computeCohortCloseRate(cohortAfcClosings, referralsForMc);
      mcKpiRaw.afcCloseRate.set(id, afcCloseRate);
      mcKpiDisplayMap.afcCloseRate.set(
        id,
        `${afcCloseRate.toFixed(1)}% (${cohortAfcClosings}/${referralsForMc})`
      );
    }
    if (dealCount > 0) {
      const afcContractCloseRate = (closedDealsWithAfc / dealCount) * 100;
      mcKpiRaw.afcContractCloseRate.set(id, afcContractCloseRate);
      mcKpiDisplayMap.afcContractCloseRate.set(
        id,
        `${afcContractCloseRate.toFixed(1)}% (${closedDealsWithAfc}/${dealCount})`
      );
    }

    // Set KEY deal counts for every ranked MC (including 0) so non-dealers
    // normalize to floor scores rather than receiving a neutral fill.
    mcKpiRaw.dealsWithoutAfc.set(id, dealsWithoutAfc);
    mcKpiDisplayMap.dealsWithoutAfc.set(id, dealsWithoutAfc.toLocaleString());
    mcKpiRaw.dealsWithoutAssignedAgent.set(id, dealsWithoutAssignedAgent);
    mcKpiDisplayMap.dealsWithoutAssignedAgent.set(id, dealsWithoutAssignedAgent.toLocaleString());
    mcKpiRaw.dealCount.set(id, dealCount);
    mcKpiDisplayMap.dealCount.set(id, dealCount.toLocaleString());

    mcKpiRaw.totalRevenueGenerated.set(id, realizedRevenue);
    mcKpiDisplayMap.totalRevenueGenerated.set(
      id,
      `$${Math.round(realizedRevenue / 100).toLocaleString()}`
    );

    mcKpiRaw.referralCount.set(id, referralsForMc);
    mcKpiDisplayMap.referralCount.set(id, referralsForMc.toLocaleString());

    if (referralsForMc > 0) {
      // M-17: use cohort-aligned revenue (revenue from referrals created in
      // this timeframe) so the numerator matches the denominator cohort.
      const cohortRevenue = cohortRevenueByMcMap.get(id) ?? 0;
      const revenuePerReferral = cohortRevenue / referralsForMc;
      mcKpiRaw.revenuePerReferral.set(id, revenuePerReferral);
      mcKpiDisplayMap.revenuePerReferral.set(id, `$${Math.round(revenuePerReferral / 100).toLocaleString()}`);
    }

    const velocityValues = mcVelocityDaysMap.get(id) ?? [];
    if (velocityValues.length > 0) {
      const medianDays = computeMedian(velocityValues);
      mcKpiRaw.closeVelocityMedianDays.set(id, medianDays);
      mcKpiDisplayMap.closeVelocityMedianDays.set(id, `${medianDays.toFixed(1)} days`);
    }

    const terminated = mcTerminatedMap.get(id);
    const closedDeals = mcTotalClosedDealsMap.get(id) ?? 0;
    const outcomeCount = (terminated?.total ?? 0) + closedDeals;
    if (outcomeCount > 0) {
      const financingTerminationCount = terminated?.reasons.financing ?? 0;
      const financingTerminationRate = (financingTerminationCount / outcomeCount) * 100;
      mcKpiRaw.financingTerminationRate.set(id, financingTerminationRate);
      mcKpiDisplayMap.financingTerminationRate.set(
        id,
        `${financingTerminationRate.toFixed(1)}% (${financingTerminationCount})`
      );
    }

    const totalEligibleDealsForPushbackRate = mcEligibleDealsForPushbackRateMap.get(id) ?? 0;
    if (totalEligibleDealsForPushbackRate > 0) {
      const pushbackStats = mcPushbackStatsMap.get(id);
      const dealsWithPushback = pushbackStats?.dealsWithPushback ?? 0;
      const dealPushbackRate = (dealsWithPushback / totalEligibleDealsForPushbackRate) * 100;
      mcKpiRaw.dealPushbackRate.set(id, dealPushbackRate);
      mcKpiDisplayMap.dealPushbackRate.set(
        id,
        `${dealPushbackRate.toFixed(1)}% (${dealsWithPushback}/${totalEligibleDealsForPushbackRate})`
      );
    }

    const npsScore = lenderNpsMap.get(id);
    if (npsScore != null) {
      mcKpiRaw.npsScore.set(id, npsScore);
      mcKpiDisplayMap.npsScore.set(id, npsScore.toFixed(1));
    }
  }

  const mcKpiNormalized: Record<McKpiKey, Map<string, number>> = {
    afcCloseRate: normalizeAhaKpiMap(mcKpiRaw.afcCloseRate, false),
    afcContractCloseRate: normalizeAhaKpiMap(mcKpiRaw.afcContractCloseRate, false),
    dealsWithoutAfc: normalizeAhaKpiMap(mcKpiRaw.dealsWithoutAfc, true),
    dealsWithoutAssignedAgent: normalizeAhaKpiMap(mcKpiRaw.dealsWithoutAssignedAgent, true),
    dealCount: normalizeAhaKpiMap(mcKpiRaw.dealCount, false),
    referralCount: normalizeAhaKpiMap(mcKpiRaw.referralCount, false),
    totalRevenueGenerated: normalizeAhaKpiMap(mcKpiRaw.totalRevenueGenerated, false),
    revenuePerReferral: normalizeAhaKpiMap(mcKpiRaw.revenuePerReferral, false),
    closeVelocityMedianDays: normalizeAhaKpiMap(mcKpiRaw.closeVelocityMedianDays, true),
    dealPushbackRate: normalizeAhaKpiMap(mcKpiRaw.dealPushbackRate, true),
    financingTerminationRate: normalizeAhaKpiMap(mcKpiRaw.financingTerminationRate, true),
    npsScore: normalizeAhaKpiMap(mcKpiRaw.npsScore, false)
  };

  const mcKpiLeaderboard: McRankedEntry[] = Array.from(mcIdsForRanking).map((id) => {
    let weightedSum = 0;
    let totalWeight = 0;
    const referralCount = referralByMcMap.get(id) ?? 0;
    const revenueCents = mcRevenueMap.get(id)?.revenue ?? 0;
    const kpis: McRankedEntry['kpis'] = [];

    for (const key of MC_KPI_ORDER) {
      const rawValue = mcKpiRaw[key].get(id);
      const neutralFilled = rawValue == null;
      const normalizedScore = neutralFilled
        ? AHA_NEUTRAL_SCORE
        : mcKpiNormalized[key].get(id) ?? AHA_NEUTRAL_SCORE;
      const weight = MC_KPI_WEIGHTS[key];
      // M-11 / U-5: exclude neutral-filled KPIs from the composite denominator
      // so the score reflects measured performance only.
      if (!neutralFilled) {
        weightedSum += normalizedScore * weight;
        totalWeight += weight;
      }
      kpis.push({
        label: MC_KPI_LABELS[key],
        key,
        rawValue: rawValue ?? 0,
        displayValue: neutralFilled
          ? 'No data (neutral)'
          : mcKpiDisplayMap[key].get(id) ?? String(Math.round(rawValue)),
        normalizedScore: Math.round(normalizedScore * 10) / 10,
        weight: MC_KPI_TIERS[key],
        neutralFilled
      });
    }

    const baseScore = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : AHA_NEUTRAL_SCORE;
    const reliabilityFactor = Math.max(
      MC_MIN_RELIABILITY_FACTOR,
      computeAhaReliabilityFactor(referralCount, MC_MIN_REFERRALS_FOR_RANK)
    );
    const score = Math.round(baseScore * reliabilityFactor * 10) / 10;

    return {
      id,
      name: lenderNameMap.get(id) ?? 'Unknown MC',
      score,
      baseScore,
      reliabilityFactor: Math.round(reliabilityFactor * 1000) / 1000,
      rank: 0,
      qualified: referralCount >= MC_MIN_REFERRALS_FOR_RANK,
      referralCount,
      revenueCents,
      kpis
    };
  });
  mcKpiLeaderboard.sort((a, b) =>
    compareAhaRankedAgents(
      { id: a.id, score: a.score, referralCount: a.referralCount, netCommissionCents: a.revenueCents },
      { id: b.id, score: b.score, referralCount: b.referralCount, netCommissionCents: b.revenueCents }
    )
  );
  mcKpiLeaderboard.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  const latestPaymentByReferralId = new Map<string, AggregatedPayment>();
  paymentsByNetwork.forEach((payment) => {
    const referralId = payment.referral?._id?.toString();
    if (!referralId) return;
    const current = latestPaymentByReferralId.get(referralId);
    if (!current) {
      latestPaymentByReferralId.set(referralId, payment);
      return;
    }
    if (new Date(payment.updatedAt).getTime() > new Date(current.updatedAt).getTime()) {
      latestPaymentByReferralId.set(referralId, payment);
    }
  });

  const mcCandidateReferrals = referralsByNetwork.filter((referral) => {
    if (!referral.lender) return false;
    if (getReferralDesignation(referral) !== 'AHA_OOS') return false;
    const normalizedStatus = normalizeStatusKey(referral.status);
    const referralId = referral._id.toString();
    const linkedPayment = latestPaymentByReferralId.get(referralId);
    if (isTerminalReferralStatus(referral.status)) return false;
    if (linkedPayment && isTerminalPaymentStatus(linkedPayment.status)) return false;
    if (linkedPayment && UNDER_CONTRACT_STATUSES.has(linkedPayment.status)) return false;
    if (!AFC_RISK_TARGET_STATUS_KEYS.has(normalizedStatus)) return false;
    const inferredDealSide = resolveDealSideForMetrics(
      null,
      referral.dealSide ?? null,
      referral.clientType ?? null
    );
    if ((referral.org ?? null) !== 'AFC') return false;
    if (referral.clientType === 'Seller') return false;
    if (inferredDealSide === 'sell') return false;
    return true;
  });
  const mcRiskTextByReferralId = new Map<string, string[]>();
  const appendRiskText = (referralId: string, value: string | null | undefined) => {
    const text = (value ?? '').trim();
    if (!text) return;
    const current = mcRiskTextByReferralId.get(referralId) ?? [];
    if (!current.includes(text)) {
      current.push(text);
    }
    mcRiskTextByReferralId.set(referralId, current);
  };
  mcCandidateReferrals.forEach((referral) => {
    const referralId = referral._id.toString();
    (referral.notes ?? []).forEach((note) => appendRiskText(referralId, note.content));
  });

  const mcAfcRiskCallList: McAfcRiskCallListEntry[] = mcCandidateReferrals
    .map((referral) => {
      const referralId = referral._id.toString();
      const linkedPayment = latestPaymentByReferralId.get(referralId);
      const mcId = referral.lender?.toString() ?? null;
      const agentId = referral.assignedAgent?.toString() ?? null;
      const normalizedStatus = normalizeStatusKey(referral.status);
      const statusUpdatedAt = new Date(referral.statusLastUpdated ?? referral.createdAt);
      const lastUpdatedAt = new Date(referral.updatedAt ?? referral.statusLastUpdated ?? referral.createdAt);
      const statusUpdatedTime = statusUpdatedAt.getTime();
      const lastUpdatedTime = lastUpdatedAt.getTime();
      const daysInStatus = Number.isNaN(statusUpdatedTime)
        ? 0
        : Math.max(0, differenceInCalendarDays(now, statusUpdatedAt));
      const daysSinceLastUpdated = Number.isNaN(lastUpdatedTime)
        ? 0
        : Math.max(0, differenceInCalendarDays(now, lastUpdatedAt));
      const editedAfterStatus =
        !Number.isNaN(statusUpdatedTime) && !Number.isNaN(lastUpdatedTime) && lastUpdatedTime - statusUpdatedTime > 60_000;
      const stalePageTrigger = editedAfterStatus
        ? daysSinceLastUpdated >= AFC_RISK_RESURFACE_DAYS
        : daysInStatus >= AFC_RISK_STALE_DAYS;
      // Note signals are computed up front: a fresh In Communication referral
      // whose notes already show outside-lender intent must not be filtered out
      // by the stale-days gate.
      const noteSignal = scoreOutsideLenderNoteSignals(mcRiskTextByReferralId.get(referralId) ?? []);
      const statusAgeEligible =
        normalizedStatus === 'active_lead' ||
        normalizedStatus === 'showing_homes' ||
        (normalizedStatus === 'in_communication' &&
          (daysInStatus >= AFC_RISK_STALE_DAYS || noteSignal.score > 0));
      if (!statusAgeEligible) {
        return null;
      }

      let riskScore = 0;
      const reasons: { label: string; score: number }[] = [];
      let hasQualifyingTrigger = false;

      if (linkedPayment && linkedPayment.usedAfc !== true) {
        riskScore += 35;
        reasons.push({ label: 'AFC not attached on deal record', score: 35 });
        hasQualifyingTrigger = true;
      }

      if (!agentId) {
        riskScore += 12;
        reasons.push({ label: 'No assigned agent', score: 12 });
      }

      if (stalePageTrigger) {
        hasQualifyingTrigger = true;
        if (daysSinceLastUpdated >= 30) {
          riskScore += 25;
          reasons.push({ label: `${daysSinceLastUpdated} days since referral page update`, score: 25 });
        } else if (daysSinceLastUpdated >= 14) {
          riskScore += 18;
          reasons.push({ label: `${daysSinceLastUpdated} days since referral page update`, score: 18 });
        } else {
          riskScore += 12;
          reasons.push({ label: `${daysSinceLastUpdated} days since referral page update`, score: 12 });
        }
      }

      if (noteSignal.score > 0) {
        riskScore += noteSignal.score;
        hasQualifyingTrigger = true;
      }
      if (noteSignal.reasons.length > 0) {
        noteSignal.reasons.forEach((reason) => {
          reasons.push(reason);
        });
      }

      const outsideLossRate = mcId
        ? (mcOutsideLenderLossForAfcRiskMap.get(mcId) ?? 0) /
          Math.max(mcTotalClosedDealsForAfcRiskMap.get(mcId) ?? 1, 1)
        : 0;
      const mcClosedSampleSize = mcId ? mcTotalClosedDealsForAfcRiskMap.get(mcId) ?? 0 : 0;
      const historicalRiskBoost = computeHistoricalRiskBoost(outsideLossRate, mcClosedSampleSize);
      if (
        mcClosedSampleSize >= AFC_RISK_MIN_HISTORICAL_SAMPLE &&
        outsideLossRate >= AFC_RISK_HIGH_OUTSIDE_LOSS_RATE_THRESHOLD &&
        historicalRiskBoost > 0
      ) {
        riskScore += historicalRiskBoost;
        hasQualifyingTrigger = true;
        reasons.push({
          label: `${AFC_RISK_MC_LOSS_REASON_PREFIX} ${(outsideLossRate * 100).toFixed(1)}% (${mcClosedSampleSize} closed)`,
          score: historicalRiskBoost
        });
      }

      const assignedAgentOutsideLossCount = mcId ? mcAssignedAgentOutsideLenderLossForAfcRiskMap.get(mcId) ?? 0 : 0;
      const assignedAgentOutsideLossRate = mcClosedSampleSize > 0 ? assignedAgentOutsideLossCount / mcClosedSampleSize : 0;
      if (
        mcClosedSampleSize >= AFC_RISK_MIN_HISTORICAL_SAMPLE &&
        assignedAgentOutsideLossRate >= 0.2 &&
        assignedAgentOutsideLossCount > 0
      ) {
        const assignedAgentLossBoost = Math.min(20, Math.round(assignedAgentOutsideLossRate * 100 * 0.4 * 10) / 10);
        riskScore += assignedAgentLossBoost;
        hasQualifyingTrigger = true;
        reasons.push({
          label: `${AFC_RISK_MC_ASSIGNED_AGENT_LOSS_REASON_PREFIX} ${(assignedAgentOutsideLossRate * 100).toFixed(1)}% (${assignedAgentOutsideLossCount})`,
          score: assignedAgentLossBoost
        });
      }

      const agentClosedSampleSize = agentId ? agentAssignedAgentClosedDealsForAfcRiskMap.get(agentId) ?? 0 : 0;
      const agentAssignedAgentOutsideLossCount = agentId
        ? agentAssignedAgentOutsideLenderLossForAfcRiskMap.get(agentId) ?? 0
        : 0;
      const agentAssignedAgentOutsideLossRate =
        agentClosedSampleSize > 0 ? agentAssignedAgentOutsideLossCount / agentClosedSampleSize : 0;
      if (
        agentClosedSampleSize >= AFC_RISK_MIN_HISTORICAL_SAMPLE &&
        agentAssignedAgentOutsideLossRate >= 0.2 &&
        agentAssignedAgentOutsideLossCount > 0
      ) {
        const agentHistoryBoost = Math.min(
          20,
          Math.round(agentAssignedAgentOutsideLossRate * 100 * 0.4 * 10) / 10
        );
        riskScore += agentHistoryBoost;
        hasQualifyingTrigger = true;
        reasons.push({
          label: `${AFC_RISK_AGENT_ASSIGNED_AGENT_LOSS_REASON_PREFIX} ${(agentAssignedAgentOutsideLossRate * 100).toFixed(1)}% (${agentAssignedAgentOutsideLossCount})`,
          score: agentHistoryBoost
        });
      }

      const source = String(referral.source ?? 'Unknown');
      const sourceNetworkKey = buildSourceNetworkKey(source, getReferralDesignation(referral));
      const sourceNetworkSampleSize = sourceNetworkTotalsForAfcRisk.get(sourceNetworkKey) ?? 0;
      const sourceNetworkAttachRate = sourceNetworkAttachRateForAfcRiskMap.get(sourceNetworkKey) ?? 1;
      const sourceNetworkThreshold = Math.min(
        AFC_RISK_LOW_ATTACH_RATE_THRESHOLD,
        Math.max(0, baselineAfcAttachRateForRisk - 0.1)
      );
      if (
        sourceNetworkSampleSize >= AFC_RISK_MIN_HISTORICAL_SAMPLE &&
        sourceNetworkAttachRate <= sourceNetworkThreshold
      ) {
        const sourcePatternBoost = Math.min(
          15,
          Math.round((baselineAfcAttachRateForRisk - sourceNetworkAttachRate) * 100 * 0.5 * 10) / 10
        );
        if (sourcePatternBoost > 0) {
          riskScore += sourcePatternBoost;
          hasQualifyingTrigger = true;
          reasons.push({
            label: `${AFC_RISK_SOURCE_PATTERN_REASON_PREFIX} ${(sourceNetworkAttachRate * 100).toFixed(1)}% (${sourceNetworkSampleSize} closed)`,
            score: sourcePatternBoost
          });
        }
      }

      const normalizedRiskScore = Math.min(100, Math.round(riskScore * 10) / 10);
      const riskTier: McAfcRiskCallListEntry['riskTier'] =
        normalizedRiskScore >= 70
          ? 'high'
          : normalizedRiskScore >= AFC_RISK_AT_RISK_SCORE_THRESHOLD
            ? 'medium'
            : 'low';

      const topReasons = prioritizeAfcRiskReasons(reasons, outsideLossRate);
      const hasOutsideLenderNoteSignal = noteSignal.reasons.some(
        (reason) =>
          reason.label.startsWith(AFC_RISK_OUTSIDE_NOTE_REASON_PREFIX) ||
          reason.label.startsWith(AFC_RISK_OUTSIDE_NOTE_SOFT_REASON_PREFIX)
      );
      const hasHighOutsideLenderLoss = outsideLossRate >= AFC_RISK_HIGH_OUTSIDE_LOSS_RATE_THRESHOLD;

      return {
        entry: {
          rowId: linkedPayment?._id?.toString() ?? referralId,
          referralId,
          borrowerName: referral.borrower?.name ?? 'Unknown',
          mcId,
          mcName: mcId ? (lenderNameMap.get(mcId) ?? null) : null,
          agentId,
          agentName: agentId ? (agentNameMap.get(agentId) ?? null) : null,
          status: (referral.status ?? 'New Lead').replace(/_/g, ' '),
          loanFileNumber: referral.loanFileNumber?.trim() || null,
          lastUpdatedAt: Number.isNaN(lastUpdatedTime) ? null : lastUpdatedAt.toISOString(),
          daysSinceLastUpdated,
          daysInStatus,
          usedAfc: linkedPayment?.usedAfc ?? null,
          riskScore: normalizedRiskScore,
          riskTier,
          reasons: topReasons
        },
        hasHighOutsideLenderLoss,
        hasOutsideLenderNoteSignal,
        hasQualifyingTrigger,
        stalePageTrigger
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null && item.hasQualifyingTrigger)
    .sort(
      (a, b) =>
        Number(b.hasHighOutsideLenderLoss) - Number(a.hasHighOutsideLenderLoss) ||
        Number(b.hasOutsideLenderNoteSignal) - Number(a.hasOutsideLenderNoteSignal) ||
        Number(b.stalePageTrigger) - Number(a.stalePageTrigger) ||
        b.entry.riskScore - a.entry.riskScore ||
        b.entry.daysSinceLastUpdated - a.entry.daysSinceLastUpdated ||
        a.entry.borrowerName.localeCompare(b.entry.borrowerName)
    )
    .map((item) => item.entry);

  // Agent Leaderboard: Count referrals per agent from filtered referrals
  const agentReferralCount = new Map<string, number>();
  filteredReferrals.forEach((referral) => {
    const key = referral.assignedAgent ? referral.assignedAgent.toString() : 'unassigned';
    agentReferralCount.set(key, (agentReferralCount.get(key) ?? 0) + 1);
  });

  // Agent Revenue Map: Comprehensive tracking of agent performance metrics
  // - revenue: Realized revenue (received amounts)
  // - expected: Outstanding expected revenue
  // - closed: Number of closed deals
  // - totalReferrals: Total referrals assigned to agent
  // - commissionCents/Percentages: For calculating average commission
  // - referralFeePercentages: For calculating average referral fee
  // - netCommissionCents: Agent's net earnings (commission - referral fee paid)
  // - closedVolumeCents: Total contract value of closed deals
  const agentRevenueMap = new Map<
    string,
    {
      revenue: number;
      expected: number;
      closed: number;
      totalReferrals: number;
      commissionCents: number[];
      commissionPercentages: number[];
      referralFeePercentages: number[];
      netCommissionCents: number;
      closedVolumeCents: number;
    }
  >();
  // M-23: count referrals that entered the Lost status within this timeframe
  // (same semantics as the AHA/AGIT lostDeals series) rather than referrals
  // created in this timeframe that happen to be Lost today. This keeps the
  // "Lost referrals by agent" table in-sync with a changing timeframe.
  // Losses are split by reason: only those the agent could have influenced count
  // against them. Losses that happened before the agent could reach the borrower
  // are reported separately as lead quality.
  const agentLostDealsMap = new Map<string, number>();
  const agentUnattributableLostMap = new Map<string, number>();
  lostReferrals.forEach((referral) => {
    const key = referral.assignedAgent ? referral.assignedAgent.toString() : 'unassigned';
    const target = isAttributableLoss(referral) ? agentLostDealsMap : agentUnattributableLostMap;
    target.set(key, (target.get(key) ?? 0) + 1);
  });

  // Cash stays on the paid/invoice date. Closed-deal size, commission, and
  // referral-fee averages use the closing date so a payment received this
  // period does not count as a close this period.
  filteredPaymentsByNetwork.forEach((payment) => {
    if (payment.status === 'terminated') {
      return;
    }
    const key = payment.referral?.assignedAgent ? payment.referral.assignedAgent.toString() : 'unassigned';
    const current = agentRevenueMap.get(key) ?? {
      revenue: 0,
      expected: 0,
      closed: 0,
      totalReferrals: agentReferralCount.get(key) ?? 0,
      commissionCents: [],
      commissionPercentages: [],
      referralFeePercentages: [],
      netCommissionCents: 0,
      closedVolumeCents: 0
    };
    const isOutsideAgentDeal = payment.agentAttribution === 'OUTSIDE_AGENT';

    // M-20: Agent "Revenue Paid" leaderboard must only sum actually-paid payments.
    // Any non-'paid' status with a receivedAmount value should not contribute.
    if (!isOutsideAgentDeal && payment.status === 'paid') {
      current.revenue += payment.receivedAmountCents ?? 0;
      const { commissionCents, referralFeeCents } = resolveClosedDealCommercials(payment);
      if (commissionCents > 0) {
        const paidReferralFeeCents = payment.receivedAmountCents ?? referralFeeCents;
        current.netCommissionCents += commissionCents - paidReferralFeeCents;
      }
    }
    if (!isOutsideAgentDeal) {
      current.expected += calculateOutstandingExpected(payment);
    }
    current.totalReferrals = agentReferralCount.get(key) ?? current.totalReferrals;
    agentRevenueMap.set(key, current);
  });

  paymentsByNetwork.forEach((payment) => {
    if (!CLOSED_DEAL_STATUSES.has(payment.status)) return;
    if (payment.agentAttribution === 'OUTSIDE_AGENT') return;
    if (!isDealClosedInWindow(dealClosingDateInput(payment), timeframeStart, timeframeEnd)) return;

    const key = payment.referral?.assignedAgent ? payment.referral.assignedAgent.toString() : 'unassigned';
    const current = agentRevenueMap.get(key) ?? {
      revenue: 0,
      expected: 0,
      closed: 0,
      totalReferrals: agentReferralCount.get(key) ?? 0,
      commissionCents: [],
      commissionPercentages: [],
      referralFeePercentages: [],
      netCommissionCents: 0,
      closedVolumeCents: 0
    };
    const {
      contractPriceCents,
      referralFeePercent,
      commissionPercent,
      commissionCents
    } = resolveClosedDealCommercials(payment);

    current.closed += 1;
    if (contractPriceCents > 0) {
      current.closedVolumeCents += contractPriceCents;
    }
    if (commissionPercent > 0) {
      current.commissionPercentages.push(commissionPercent);
    }
    if (commissionCents > 0) {
      current.commissionCents.push(commissionCents);
    }
    if (referralFeePercent && referralFeePercent > 0) {
      current.referralFeePercentages.push(referralFeePercent);
    }
    current.totalReferrals = agentReferralCount.get(key) ?? current.totalReferrals;
    agentRevenueMap.set(key, current);
  });

  const agentReferralLeaderboard = Array.from(agentReferralCount.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      referrals: value
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.referrals - a.referrals);

  const agentCloseRateLeaderboard = Array.from(agentReferralCount.entries())
    .map(([key, totalReferrals]) => {
      const dealsClosed = cohortClosedByAgentMap.get(key) ?? 0;
      return {
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      closeRate: computeCohortCloseRate(dealsClosed, totalReferrals),
      dealsClosed,
      totalReferrals
      };
    })
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.closeRate - a.closeRate);

  const agentRevenuePaid = Array.from(agentRevenueMap.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      revenueCents: value.revenue
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.revenueCents - a.revenueCents);

  const agentRevenueExpected = Array.from(agentRevenueMap.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      revenueCents: value.expected
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.revenueCents - a.revenueCents);

  const agentAverageClosedDeal = Array.from(agentRevenueMap.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      revenueCents: value.closed > 0 ? value.closedVolumeCents / value.closed : 0,
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => (b.revenueCents ?? 0) - (a.revenueCents ?? 0));

  const agentCommissionValues = Array.from(agentRevenueMap.values())
    .flatMap((value) => value.commissionCents);
  const averageAgentCommissionCents = computeAverage(agentCommissionValues);

  const agentCommissionPercentages = Array.from(agentRevenueMap.values())
    .flatMap((value) => value.commissionPercentages);
  const averageAgentCommissionPercent = computeAverage(agentCommissionPercentages);
  const agentCommissionSampleSize = agentCommissionPercentages.length;

  const agentReferralFeePercentages = Array.from(agentRevenueMap.values())
    .flatMap((value) => value.referralFeePercentages);
  const averageReferralFeePercent = computeAverage(agentReferralFeePercentages);
  const referralFeeSampleSize = agentReferralFeePercentages.length;

  const agentNetRevenue = Array.from(agentRevenueMap.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      revenueCents: value.netCommissionCents
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.revenueCents - a.revenueCents);

  const agentLostDeals = Array.from(
    new Set([...agentLostDealsMap.keys(), ...agentUnattributableLostMap.keys()])
  )
    .map((key) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      referrals: agentLostDealsMap.get(key) ?? 0,
      unattributableReferrals: agentUnattributableLostMap.get(key) ?? 0
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.referrals - a.referrals);

  // Lead-quality view: losses we did not charge to the agent, grouped by the MC and
  // the lead source that sent them. Repeat "already had an agent" from one source is
  // a source problem, not an agent problem.
  const unattributableByMcMap = new Map<string, number>();
  const unattributableBySourceMap = new Map<string, number>();
  const unattributableByReasonMap = new Map<string, number>();
  let attributableLostCount = 0;
  let unattributableLostCount = 0;
  let classifiedLostCount = 0;

  lostReferrals.forEach((referral) => {
    if (referral.lostReason) {
      classifiedLostCount += 1;
    }
    if (isAttributableLoss(referral)) {
      attributableLostCount += 1;
      return;
    }
    unattributableLostCount += 1;

    const mcKey = referral.lender ? referral.lender.toString() : 'unassigned';
    unattributableByMcMap.set(mcKey, (unattributableByMcMap.get(mcKey) ?? 0) + 1);

    const sourceKey = normalizeOptionalText(referral.source) ?? 'Unknown source';
    unattributableBySourceMap.set(sourceKey, (unattributableBySourceMap.get(sourceKey) ?? 0) + 1);

    const reasonKey = referral.lostReason ?? 'other';
    unattributableByReasonMap.set(reasonKey, (unattributableByReasonMap.get(reasonKey) ?? 0) + 1);
  });

  const sortByCountThenName = (
    a: { count: number; name: string },
    b: { count: number; name: string }
  ) => b.count - a.count || a.name.localeCompare(b.name);

  const lostAttribution = {
    attributableCount: attributableLostCount,
    unattributableCount: unattributableLostCount,
    totalCount: attributableLostCount + unattributableLostCount,
    classifiedCount: classifiedLostCount,
    classifiedRatePercent: safePercent(
      classifiedLostCount,
      attributableLostCount + unattributableLostCount
    ),
    unattributableByMc: Array.from(unattributableByMcMap.entries())
      .map(([id, count]) => ({
        id,
        name: id === 'unassigned' ? 'Unassigned MC' : lenderNameMap.get(id) ?? 'Unknown MC',
        count
      }))
      .sort(sortByCountThenName),
    unattributableBySource: Array.from(unattributableBySourceMap.entries())
      .map(([name, count]) => ({ id: name, name, count }))
      .sort(sortByCountThenName),
    unattributableByReason: Array.from(unattributableByReasonMap.entries())
      .map(([reason, count]) => ({
        id: reason,
        name: LOST_REASON_LABELS[reason as LostReason] ?? 'Other',
        count
      }))
      .sort(sortByCountThenName)
  };

  const agentCreatedMcAssignmentCount = new Map<string, number>();
  filteredReferrals.forEach((referral) => {
    if (referral.origin === 'agent' && referral.lender && referral.assignedAgent) {
      const key = referral.assignedAgent.toString();
      agentCreatedMcAssignmentCount.set(key, (agentCreatedMcAssignmentCount.get(key) ?? 0) + 1);
    }
  });

  const agentCreatedMcLeaderboard = Array.from(agentCreatedMcAssignmentCount.entries())
    .map(([key, value]) => ({
      id: key,
      name: key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent',
      referrals: value
    }))
    .filter((entry) => isAgentIncludedInLeaderboards(entry.id))
    .sort((a, b) => b.referrals - a.referrals);

  // AHA / AHA OOS agent leaderboards — composite score (0–100) per agent
  type AhaRankedAgent = {
    id: string;
    name: string;
    score: number;
    baseScore: number;
    reliabilityFactor: number;
    rank: number;
    qualified: boolean;
    referralCount: number;
    netCommissionCents: number;
    kpis: {
      label: string;
      key: string;
      rawValue: number;
      displayValue: string;
      normalizedScore: number;
      weight: 'high' | 'medium' | 'low';
      neutralFilled: boolean;
    }[];
  };
  type AhaLeaderboardsResult = { rankedAgents: AhaRankedAgent[] };
  const AHA_MIN_REFERRALS_FOR_RANK = 3;
  const AHA_MIN_CLOSED_DEALS_FOR_DEAL_SIZE = 3;

  const AHA_KPI_WEIGHTS: Record<string, number> = {
    closeRate: 5,
    underContractRate: 3, afcAttachRate: 3, npsScore: 3, lostDeals: 3, avgDaysToContract: 3,
    revenuePaid: 2, avgTimeToFirstContact: 2,
    avgDealSize: 1, netCommission: 1, referralCount: 1, crmUsage: 1,
  };
  const AHA_KPI_TIERS: Record<string, 'high' | 'medium' | 'low'> = {
    closeRate: 'high', underContractRate: 'high', afcAttachRate: 'high', npsScore: 'high',
    lostDeals: 'high', avgDaysToContract: 'high',
    revenuePaid: 'medium', avgTimeToFirstContact: 'medium',
    avgDealSize: 'low', netCommission: 'low', referralCount: 'low', crmUsage: 'low',
  };
  const AHA_KPI_LABELS: Record<string, string> = {
    closeRate: 'Close Rate', underContractRate: 'Under Contract Rate',
    afcAttachRate: 'AFC Attach Rate', npsScore: 'NPS Score',
    lostDeals: 'Lost Deals', avgDaysToContract: 'Avg. Days to Contract',
    revenuePaid: 'Revenue Paid', avgTimeToFirstContact: 'Avg. Time to First Contact',
    avgDealSize: 'Avg. Deal Size', netCommission: 'Net Commission',
    referralCount: 'Referral Count', crmUsage: 'CRM Usage',
  };
  const AHA_KPI_ORDER = [
    'closeRate', 'underContractRate', 'afcAttachRate', 'lostDeals',
    'avgDaysToContract', 'npsScore', 'revenuePaid', 'avgTimeToFirstContact',
    'avgDealSize', 'netCommission', 'referralCount', 'crmUsage',
  ];
  const CRM_USAGE_CHANNELS: Array<'note' | 'status' | 'update' | 'call' | 'sms' | 'email'> = [
    'note',
    'status',
    'update',
    'call',
    'sms',
    'email'
  ];

  const formatAhaKpiDisplay = (key: string, raw: number): string => {
    switch (key) {
      case 'closeRate':
      case 'afcAttachRate':
      case 'underContractRate':
        return `${raw.toFixed(1)}%`;
      case 'revenuePaid':
      case 'avgDealSize':
      case 'netCommission': {
        const dollars = raw / 100;
        if (Math.abs(dollars) >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(1)}M`;
        if (Math.abs(dollars) >= 1_000) return `$${(dollars / 1_000).toFixed(0)}K`;
        return `$${Math.round(dollars)}`;
      }
      case 'avgDaysToContract':
        return `${Math.round(raw)} days`;
      case 'avgTimeToFirstContact':
        return `${raw.toFixed(1)} hrs`;
      case 'crmUsage':
        return `${Math.round(raw)} pts`;
      default:
        return String(Math.round(raw));
    }
  };

  const buildAhaAgentLeaderboards = async (
    bucketReferrals: DashboardReferral[],
    bucketPayments: AggregatedPayment[],
    bucketAllNetworkPayments: AggregatedPayment[]
  ): Promise<AhaLeaderboardsResult> => {
    const getName = (key: string) =>
      key === 'unassigned' ? 'Unassigned Agent' : agentNameMap.get(key) ?? 'Unknown Agent';

    const referralCountMap = new Map<string, number>();
    const lostDealsMap = new Map<string, number>();
    const underContractCountMap = new Map<string, number>();
    const slaContractDaysMap = new Map<string, number[]>();
    const slaFirstContactMap = new Map<string, number[]>();
    const bucketReferralIds = new Set(bucketReferrals.map((r) => r._id.toString()));
    const referralIdToAgentKey = new Map<string, string>();
    const cohortClosedCountMap = new Map<string, number>();

    bucketReferrals.forEach((r) => {
      const key = r.assignedAgent?.toString() ?? 'unassigned';
      referralIdToAgentKey.set(r._id.toString(), key);
      referralCountMap.set(key, (referralCountMap.get(key) ?? 0) + 1);
      const lostAt = r.statusLastUpdated ?? r.updatedAt ?? r.createdAt;
      // Only attributable losses feed the composite score: a borrower who was
      // never reachable, or who already had an agent, is not the agent's miss.
      if (isAttributableLoss(r) && isWithinTimeframe(lostAt)) {
        lostDealsMap.set(key, (lostDealsMap.get(key) ?? 0) + 1);
      }
      if (r.sla) {
        const stored = r.sla.daysToContract;
        let daysToContract: number | null = null;
        if (stored != null && stored >= 0) {
          daysToContract = stored;
        } else {
          // Anchor on min(referralDate, createdAt), matching the admin SLA path,
          // so a referralDate backfilled after createdAt doesn't inflate the metric.
          const leadStart = getReferralTimeframeAnchor(r);
          const lastUC = r.sla.lastUnderContractAt ? new Date(r.sla.lastUnderContractAt) : null;
          if (leadStart && lastUC && lastUC >= leadStart) {
            daysToContract = differenceInCalendarDays(lastUC, leadStart);
          }
        }
        if (daysToContract != null && daysToContract >= 0) {
          const arr = slaContractDaysMap.get(key) ?? [];
          arr.push(daysToContract);
          slaContractDaysMap.set(key, arr);
        }
        const firstContact = r.sla.timeToFirstAgentContactHours;
        if (firstContact != null) {
          const arr = slaFirstContactMap.get(key) ?? [];
          arr.push(firstContact);
          slaFirstContactMap.set(key, arr);
        }
      }
    });

    referralCohortPayments.forEach((payment) => {
      const referralId = payment.referral?._id?.toString();
      if (!referralId || !bucketReferralIds.has(referralId) || !isClosedDealEligible(payment)) {
        return;
      }
      const key = payment.referral?.assignedAgent?.toString() ?? 'unassigned';
      cohortClosedCountMap.set(key, (cohortClosedCountMap.get(key) ?? 0) + 1);
    });

    const bucketReferralObjectIds = Array.from(bucketReferralIds, (id) => new Types.ObjectId(id));

    // Under Contract Rate: distinct referrals that ever had a deal/payment in any
    // status (including terminated) attributed to the assigned agent. A dedicated
    // query is needed because the shared payment aggregation excludes 'terminated'.
    const ANY_DEAL_STATUSES: Array<AggregatedPayment['status']> = [
      'under_contract',
      'past_inspection',
      'past_appraisal',
      'clear_to_close',
      'closed',
      'payment_sent',
      'paid',
      'terminated',
    ];
    const referralIdsWithAttributedDeal = bucketReferralObjectIds.length
      ? await Payment.distinct('referralId', {
          referralId: { $in: bucketReferralObjectIds },
          status: { $in: ANY_DEAL_STATUSES },
          usedAssignedAgent: true,
          agentAttribution: { $ne: 'OUTSIDE_AGENT' },
        })
      : [];
    for (const refId of referralIdsWithAttributedDeal) {
      const key = referralIdToAgentKey.get(refId.toString());
      if (!key) continue;
      underContractCountMap.set(key, (underContractCountMap.get(key) ?? 0) + 1);
    }

    const activityMatch: {
      referralId: { $in: Types.ObjectId[] };
      actor: 'Agent';
      actorId: { $exists: true; $ne: null };
      channel: { $in: Array<'note' | 'status' | 'update' | 'call' | 'sms' | 'email'> };
      createdAt?: { $gte?: Date; $lte?: Date };
    } = {
      referralId: { $in: bucketReferralObjectIds },
      actor: 'Agent',
      actorId: { $exists: true, $ne: null },
      channel: { $in: CRM_USAGE_CHANNELS }
    };
    if (timeframeStart || timeframeEnd) {
      activityMatch.createdAt = {};
      if (timeframeStart) {
        activityMatch.createdAt.$gte = timeframeStart;
      }
      if (timeframeEnd) {
        activityMatch.createdAt.$lte = timeframeEnd;
      }
    }
    const activityByAgentUser = bucketReferralObjectIds.length
      ? await Activity.aggregate<{ _id: Types.ObjectId; totalEvents: number; activeDaysCount: number }>([
          { $match: activityMatch },
          {
            $group: {
              _id: '$actorId',
              totalEvents: { $sum: 1 },
              activeDays: {
                $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }
              }
            }
          },
          {
            $project: {
              totalEvents: 1,
              activeDaysCount: { $size: '$activeDays' }
            }
          }
        ])
      : [];

    const agentPerfMap = new Map<
      string,
      {
        revenue: number;
        closed: number;
        afcAttachedDeals: number;
        afcEligibleDeals: number;
        closedVolumeCents: number;
        netCommissionCents: number;
      }
    >();

    bucketPayments.forEach((payment) => {
      if (payment.status === 'terminated') return;
      const key = payment.referral?.assignedAgent?.toString() ?? 'unassigned';
      const current = agentPerfMap.get(key) ?? {
        revenue: 0,
        closed: 0,
        afcAttachedDeals: 0,
        afcEligibleDeals: 0,
        closedVolumeCents: 0,
        netCommissionCents: 0
      };
      const isOutside = payment.agentAttribution === 'OUTSIDE_AGENT';
      if (!isOutside) {
        current.revenue += payment.receivedAmountCents ?? 0;
        if (payment.status === 'paid') {
          const contractPriceCents =
            payment.contractPriceCents ?? payment.referral?.closedPriceCents ?? payment.referral?.estPurchasePriceCents ?? 0;
          const commissionBps = payment.referral?.commissionBasisPoints ?? 0;
          const flatFee = payment.commissionFlatFeeCents ?? 0;
          const commissionCents = flatFee > 0
            ? flatFee
            : contractPriceCents > 0 ? (contractPriceCents * commissionBps) / 10000 : 0;
          if (commissionCents > 0) {
            const referralFeePaid = payment.receivedAmountCents ?? payment.referral?.referralFeeDueCents ?? 0;
            current.netCommissionCents += commissionCents - referralFeePaid;
          }
        }
      }
      agentPerfMap.set(key, current);
    });

    bucketAllNetworkPayments.forEach((payment) => {
      if (payment.agentAttribution === 'OUTSIDE_AGENT') return;
      if (!CLOSED_DEAL_STATUSES.has(payment.status)) return;
      if (!isDealClosedInWindow(dealClosingDateInput(payment), timeframeStart, timeframeEnd)) return;
      const key = payment.referral?.assignedAgent?.toString() ?? 'unassigned';
      const current = agentPerfMap.get(key) ?? {
        revenue: 0,
        closed: 0,
        afcAttachedDeals: 0,
        afcEligibleDeals: 0,
        closedVolumeCents: 0,
        netCommissionCents: 0
      };
      current.closed += 1;
      const contractPriceCents =
        payment.contractPriceCents ?? payment.referral?.closedPriceCents ?? payment.referral?.estPurchasePriceCents ?? 0;
      if (contractPriceCents > 0) current.closedVolumeCents += contractPriceCents;
      const dealSide = resolveDealSideForMetrics(
        payment.side,
        payment.referral?.dealSide,
        payment.referral?.clientType ?? null
      );
      if (dealSide === 'buy') {
        current.afcEligibleDeals += 1;
        if (payment.usedAfc) current.afcAttachedDeals += 1;
      }
      agentPerfMap.set(key, current);
    });

    // Build per-KPI raw value maps (exclude 'unassigned')
    const kpiRaw: Record<string, Map<string, number>> = {
      referralCount: new Map(), closeRate: new Map(), underContractRate: new Map(),
      afcAttachRate: new Map(), revenuePaid: new Map(), avgDealSize: new Map(),
      netCommission: new Map(), lostDeals: new Map(), avgDaysToContract: new Map(),
      avgTimeToFirstContact: new Map(), npsScore: new Map(), crmUsage: new Map(),
    };
    const crmUsageByAgentId = new Map<string, number>();
    activityByAgentUser.forEach((row) => {
      const agentId = agentUserIdToAgentIdMap.get(row._id.toString());
      if (!agentId) {
        return;
      }
      const usage = computeCappedActivityUsageScore(row.totalEvents, row.activeDaysCount);
      crmUsageByAgentId.set(agentId, (crmUsageByAgentId.get(agentId) ?? 0) + usage);
    });

    for (const [id, count] of referralCountMap) {
      if (id === 'unassigned') continue;
      const perf = agentPerfMap.get(id);
      kpiRaw.referralCount.set(id, count);
      kpiRaw.closeRate.set(id, count > 0 ? ((cohortClosedCountMap.get(id) ?? 0) / count) * 100 : 0);
      kpiRaw.underContractRate.set(id, count > 0 ? ((underContractCountMap.get(id) ?? 0) / count) * 100 : 0);
      kpiRaw.revenuePaid.set(id, perf?.revenue ?? 0);
      kpiRaw.netCommission.set(id, perf?.netCommissionCents ?? 0);
      kpiRaw.lostDeals.set(id, lostDealsMap.get(id) ?? 0);
      if (perf && perf.afcEligibleDeals > 0) {
        kpiRaw.afcAttachRate.set(id, (perf.afcAttachedDeals / perf.afcEligibleDeals) * 100);
      }
      if (perf && perf.closed >= AHA_MIN_CLOSED_DEALS_FOR_DEAL_SIZE) {
        kpiRaw.avgDealSize.set(id, perf.closedVolumeCents / perf.closed);
      }
      const contractDays = slaContractDaysMap.get(id);
      if (contractDays && contractDays.length > 0) {
        kpiRaw.avgDaysToContract.set(id, computeAverage(contractDays));
      }
      const firstContactHours = slaFirstContactMap.get(id);
      if (firstContactHours && firstContactHours.length > 0) {
        kpiRaw.avgTimeToFirstContact.set(id, computeAverage(firstContactHours));
      }
      const nps = agentNpsMap.get(id);
      if (nps != null) kpiRaw.npsScore.set(id, nps);
      const crmUsage = crmUsageByAgentId.get(id);
      if (crmUsage != null && crmUsage > 0) {
        kpiRaw.crmUsage.set(id, crmUsage);
      }
    }

    // Min-max normalize each KPI map
    const kpiNorm: Record<string, Map<string, number>> = {
      referralCount:         normalizeAhaKpiMap(kpiRaw.referralCount, false),
      closeRate:             normalizeAhaKpiMap(kpiRaw.closeRate, false),
      underContractRate:     normalizeAhaKpiMap(kpiRaw.underContractRate, false),
      afcAttachRate:         normalizeAhaKpiMap(kpiRaw.afcAttachRate, false),
      revenuePaid:           normalizeAhaKpiMap(kpiRaw.revenuePaid, false),
      avgDealSize:           normalizeAhaKpiMap(kpiRaw.avgDealSize, false),
      netCommission:         normalizeAhaKpiMap(kpiRaw.netCommission, false),
      lostDeals:             normalizeAhaKpiMap(kpiRaw.lostDeals, true),
      avgDaysToContract:     normalizeAhaKpiMap(kpiRaw.avgDaysToContract, true),
      avgTimeToFirstContact: normalizeAhaKpiMap(kpiRaw.avgTimeToFirstContact, true),
      npsScore:              normalizeAhaKpiMap(kpiRaw.npsScore, false),
      crmUsage:              normalizeAhaKpiMap(kpiRaw.crmUsage, false),
    };

    // Compute composite score per agent
    const rankedAgents: AhaRankedAgent[] = Array.from(kpiRaw.referralCount.keys())
      .filter((id) => id === 'unassigned' || isAgentIncludedInLeaderboards(id))
      .map((id) => {
      let weightedSum = 0;
      let totalWeight = 0;
      const kpis: AhaRankedAgent['kpis'] = [];
      const referralCount = kpiRaw.referralCount.get(id) ?? 0;
      const netCommissionCents = kpiRaw.netCommission.get(id) ?? 0;

      for (const key of AHA_KPI_ORDER) {
        const rawVal = kpiRaw[key].get(id);
        const neutralFilled = rawVal == null;
        const normalizedScore = neutralFilled
          ? AHA_NEUTRAL_SCORE
          : kpiNorm[key].get(id) ?? AHA_NEUTRAL_SCORE;
        const w = AHA_KPI_WEIGHTS[key];
        if (!neutralFilled) {
          weightedSum += normalizedScore * w;
          totalWeight += w;
        }
        kpis.push({
          label: AHA_KPI_LABELS[key],
          key,
          rawValue: rawVal ?? 0,
          displayValue: neutralFilled ? 'No data (neutral)' : formatAhaKpiDisplay(key, rawVal),
          normalizedScore: Math.round(normalizedScore * 10) / 10,
          weight: AHA_KPI_TIERS[key],
          neutralFilled,
        });
      }

      const baseScore = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : AHA_NEUTRAL_SCORE;
      const reliabilityFactor = computeAhaReliabilityFactor(referralCount, AHA_MIN_REFERRALS_FOR_RANK);
      const score = Math.round(baseScore * reliabilityFactor * 10) / 10;
      const qualified = referralCount >= AHA_MIN_REFERRALS_FOR_RANK;

      return {
        id,
        name: getName(id),
        score,
        baseScore,
        reliabilityFactor: Math.round(reliabilityFactor * 1000) / 1000,
        rank: 0,
        qualified,
        referralCount,
        netCommissionCents,
        kpis
      };
    });

    rankedAgents.sort(compareAhaRankedAgents);
    rankedAgents.forEach((a, i) => { a.rank = i + 1; });

    return { rankedAgents };
  };

  const ahaFilteredReferrals = filteredReferrals.filter((r) => getReferralDesignation(r) === 'AHA');
  const ahaOosFilteredReferrals = filteredReferrals.filter((r) => getReferralDesignation(r) === 'AHA_OOS');
  const ahaFilteredPayments = filteredPaymentsByNetwork.filter((p) => getAgentDesignation(p) === 'AHA');
  const ahaOosFilteredPayments = filteredPaymentsByNetwork.filter((p) => getAgentDesignation(p) === 'AHA_OOS');
  const ahaAllNetworkPayments = paymentsByNetwork.filter((p) => getAgentDesignation(p) === 'AHA');
  const ahaOosAllNetworkPayments = paymentsByNetwork.filter((p) => getAgentDesignation(p) === 'AHA_OOS');

  const ahaLeaderboards = await buildAhaAgentLeaderboards(
    ahaFilteredReferrals,
    ahaFilteredPayments,
    ahaAllNetworkPayments
  );
  const ahaOosLeaderboards = await buildAhaAgentLeaderboards(
    ahaOosFilteredReferrals,
    ahaOosFilteredPayments,
    ahaOosAllNetworkPayments
  );

  // Admin metrics: referrals created within timeframe and network only.
  // "Unassigned" = still in "New Lead" (not paired). "Assigned" = moved to Paired or beyond.
  const adminEligibleReferrals = filteredReferrals;
  const missingAttributionReferrals = adminEligibleReferrals
    .filter((referral) => !normalizeOptionalText(referral.source) || !normalizeOptionalText(referral.endorser))
    .map((referral) => {
      const agentId = referral.assignedAgent?.toString() ?? null;
      const mcId = referral.lender?.toString() ?? null;
      return {
        id: referral._id.toString(),
        borrowerName: referral.borrower?.name?.trim() || 'Unknown',
        status: referral.status ?? 'New Lead',
        agentName: agentId ? (agentNameMap.get(agentId) ?? null) : null,
        mcName: mcId ? (lenderNameMap.get(mcId) ?? null) : null,
        source: normalizeOptionalText(referral.source),
        endorser: normalizeOptionalText(referral.endorser),
        createdAt: referral.createdAt.toISOString(),
        referralDate: referral.referralDate ? new Date(referral.referralDate).toISOString() : null
      };
    })
    .sort((a, b) => {
      const aDate = new Date(a.referralDate ?? a.createdAt).getTime();
      const bDate = new Date(b.referralDate ?? b.createdAt).getTime();
      return bDate - aDate || a.borrowerName.localeCompare(b.borrowerName) || a.id.localeCompare(b.id);
    });

  // M-29: assignment rate must be driven by `assignedAgent` presence, not by
  // referral.status === 'New Lead' (which can be true after re-opens, etc).
  const assignedReferrals = adminEligibleReferrals.filter(
    (referral) => Boolean(referral.assignedAgent)
  ).length;
  const unassignedReferrals = adminEligibleReferrals.length - assignedReferrals;
  const assignmentRate = safePercent(assignedReferrals, adminEligibleReferrals.length);

  const slaFields = adminEligibleReferrals
    .map((referral) => referral.sla)
    .filter((sla): sla is NonNullable<typeof sla> => Boolean(sla));

  const firstContactRecords = slaFields
    .map((sla) => sla.timeToFirstAgentContactHours ?? null)
    .filter((value): value is number => value != null);
  // M-28: use SLA_THRESHOLDS.hoursToFirstConversation instead of a hard-coded 24.
  const firstContactWithin24HoursCount = firstContactRecords.filter(
    (value) => value <= SLA_THRESHOLDS.hoursToFirstConversation
  ).length;
  const firstContactWithin24HoursRate = safePercent(
    firstContactWithin24HoursCount,
    firstContactRecords.length
  );

  const firstAttempts = slaFields.map(sla => sla.timeToFirstAgentAttemptHours).filter((n): n is number => typeof n === 'number');
  const timeToFirstContactAvg = computeAverage(
    slaFields
      .map((sla) => sla.timeToFirstAgentContactHours ?? null)
      .filter((value): value is number => value != null)
  );

  const timeToAssignmentAvg = computeAverage(
    slaFields
      .map((sla) => sla.timeToAssignmentHours ?? null)
      .filter((value): value is number => value != null)
  );

  const daysToContractValues = adminEligibleReferrals
    .filter((referral): referral is typeof referral & { sla: NonNullable<typeof referral.sla> } =>
      Boolean(referral.sla)
    )
    .map((referral) => {
      const stored = referral.sla.daysToContract;
      if (stored != null && stored >= 0) return stored;

      const leadStart = getReferralTimeframeAnchor(referral);
      const lastUnderContractAt = referral.sla.lastUnderContractAt
        ? new Date(referral.sla.lastUnderContractAt)
        : null;
      if (leadStart && lastUnderContractAt && lastUnderContractAt >= leadStart) {
        return differenceInCalendarDays(lastUnderContractAt, leadStart);
      }
      return null;
    })
    .filter((value): value is number => value != null && value >= 0);
  const daysToContractAvg = computeAverage(daysToContractValues);

  const datedClosings = firstClosingByReferral(referralCohortPayments);
  const daysToCloseAvg = computeAverage(
    adminEligibleReferrals
      .map((referral) => {
        const closing = datedClosings.get(referral._id.toString());
        return closing ? closing.days : referral.sla?.daysToClose;
      })
      .filter((value): value is number => value != null && value >= 0)
  );

  const adminAverageLeadToContract = daysToContractAvg;
  const adminAverageContractToClose = daysToCloseAvg;

  // Admin task metrics: overdue, due today, completed today, 30-day trend.
  // Unfiltered AdminTask.find({}) was scanning the entire collection (growing
  // forever) on every dashboard load. We only need:
  //   - all currently-open tasks (for overdue / due-today / total counts and
  //     for "outstanding at end of day" over the 30-day trend)
  //   - tasks resolved within the trend / timeframe window (for completion
  //     counts and on-time metrics)
  const taskTrendDays = 30;
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const trendStart = startOfDay(addDays(now, -taskTrendDays + 1));
  const resolvedSince =
    timeframeStart && timeframeStart < trendStart ? timeframeStart : trendStart;

  const ADMIN_TASK_PROJECTION =
    'status dueAt dueAtOverride snoozedUntil completedAt dismissedAt createdAt updatedAt referralId ruleKey cycleKey';

  const [openTasks, resolvedTasks] = await Promise.all([
    AdminTask.find({ status: 'open' })
      .select(ADMIN_TASK_PROJECTION)
      .lean<AdminTaskLean[]>(),
    AdminTask.find({
      status: { $in: ['completed', 'dismissed'] },
      $or: [
        { completedAt: { $gte: resolvedSince } },
        { dismissedAt: { $gte: resolvedSince } },
      ],
    })
      .select(ADMIN_TASK_PROJECTION)
      .lean<AdminTaskLean[]>(),
  ]);
  const adminTasks: AdminTaskLean[] = [...openTasks, ...resolvedTasks];

  function getTaskDueBucket(effectiveDue: Date | null, status: string): 'overdue' | 'today' | 'upcoming' | null {
    if (status !== 'open') return null;
    if (!effectiveDue) return 'upcoming';
    const dueDate = new Date(effectiveDue.getFullYear(), effectiveDue.getMonth(), effectiveDue.getDate());
    const diffMs = dueDate.getTime() - todayStart.getTime();
    const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
    if (diffDays < 0) return 'overdue';
    if (diffDays === 0) return 'today';
    return 'upcoming';
  }

  let overdueTaskCount = 0;
  let dueTodayTaskCount = 0;
  const totalOpenTasks = adminTasks.filter((t) => t.status === 'open').length;
  adminTasks.forEach((task) => {
    const effectiveDue = getEffectiveDueDate(task);
    const bucket = getTaskDueBucket(effectiveDue, task.status);
    if (bucket === 'overdue') overdueTaskCount += 1;
    if (bucket === 'today') dueTodayTaskCount += 1;
  });

  const completedInTimeframeCount = adminTasks.filter((task) => {
    const at = getTaskResolvedAt(task);
    if (!at) return false;
    if (timeframeStart && at < timeframeStart) return false;
    if (timeframeEnd && at > timeframeEnd) return false;
    return true;
  }).length;

  const resolvedTasksInTimeframe = adminTasks.filter((task) => {
    const resolvedAt = getTaskResolvedAt(task);
    if (!resolvedAt) return false;
    if (timeframeStart && resolvedAt < timeframeStart) return false;
    if (timeframeEnd && resolvedAt > timeframeEnd) return false;
    return true;
  });

  const resolvedTasksWithDueDateInTimeframe = resolvedTasksInTimeframe.filter(
    (task) => getEffectiveDueDate(task, getTaskResolvedAt(task) ?? now) != null
  );

  const onTimeTaskCompletionCount = resolvedTasksWithDueDateInTimeframe.filter(
    (task) => wasTaskResolvedOnOrBeforeDueDate(task) === true
  ).length;
  const onTimeTaskCompletionSampleSize = resolvedTasksWithDueDateInTimeframe.length;

  // 30-day task activity trend: one point per day (taskTrendDays / trendStart
  // declared above so they can floor the AdminTask fetch window).
  const dayBuckets: { key: string; label: string; date: Date }[] = [];
  for (let i = 0; i < taskTrendDays; i++) {
    const d = addDays(trendStart, i);
    dayBuckets.push({
      key: format(d, 'yyyy-MM-dd'),
      label: format(d, 'MMM d'),
      date: d
    });
  }

  const createdByDay = new Map<string, number>();
  const completedByDay = new Map<string, number>();
  dayBuckets.forEach((b) => {
    createdByDay.set(b.key, 0);
    completedByDay.set(b.key, 0);
  });
  adminTasks.forEach((task) => {
    if (task.createdAt) {
      const key = format(startOfDay(new Date(task.createdAt)), 'yyyy-MM-dd');
      if (createdByDay.has(key)) createdByDay.set(key, (createdByDay.get(key) ?? 0) + 1);
    }
    if (task.completedAt) {
      const key = format(startOfDay(new Date(task.completedAt)), 'yyyy-MM-dd');
      if (completedByDay.has(key)) completedByDay.set(key, (completedByDay.get(key) ?? 0) + 1);
    }
    if (task.dismissedAt) {
      const key = format(startOfDay(new Date(task.dismissedAt)), 'yyyy-MM-dd');
      if (completedByDay.has(key)) completedByDay.set(key, (completedByDay.get(key) ?? 0) + 1);
    }
  });

  // Outstanding at end of each day: tasks created on or before that day and not completed/dismissed on or before that day
  const outstandingByDay = new Map<string, number>();
  for (const b of dayBuckets) {
    const endOfBucket = endOfDay(b.date);
    const count = adminTasks.filter((task) => {
      const created = task.createdAt ? new Date(task.createdAt) : null;
      if (!created || created > endOfBucket) return false;
      const completed = task.completedAt ? new Date(task.completedAt) : null;
      if (completed && completed <= endOfBucket) return false;
      const dismissed = task.dismissedAt ? new Date(task.dismissedAt) : null;
      if (dismissed && dismissed <= endOfBucket) return false;
      return true;
    }).length;
    outstandingByDay.set(b.key, count);
  }

  const taskActivityTrend = {
    outstanding: dayBuckets.map((b) => ({
      key: b.key,
      label: b.label,
      value: outstandingByDay.get(b.key) ?? 0
    })),
    completed: dayBuckets.map((b) => ({
      key: b.key,
      label: b.label,
      value: completedByDay.get(b.key) ?? 0
    })),
    created: dayBuckets.map((b) => ({
      key: b.key,
      label: b.label,
      value: createdByDay.get(b.key) ?? 0
    }))
  };

  // Stale active pipeline: AHA_OOS referrals not in terminal status with no activity in 14 days
  const STALE_EXCLUDED_STATUSES = new Set<string>(['Lost', 'Closed', 'Terminated', 'Under Contract']);
  const staleCutoff = addDays(now, -14);
  const activeReferrals = referralsByNetwork.filter(
    (r) =>
      !STALE_EXCLUDED_STATUSES.has((r.status as string) ?? '') &&
      getReferralDesignation(r) === 'AHA_OOS'
  );
  const activeReferralIds = activeReferrals.map((r) => r._id);
  const lastActivities =
    activeReferralIds.length > 0
      ? await Activity.aggregate<{ _id: Types.ObjectId; lastActivityAt: Date }>([
          { $match: { referralId: { $in: activeReferralIds } } },
          { $group: { _id: '$referralId', lastActivityAt: { $max: '$createdAt' } } }
        ])
      : [];
  const lastActivityMap = new Map(
    lastActivities.map((a) => [a._id.toString(), a.lastActivityAt])
  );
  const staleReferrals = activeReferrals.filter((r) => {
    const lastActivity = lastActivityMap.get(r._id.toString());
    const effectiveDate = lastActivity ?? r.updatedAt ?? r.createdAt;
    return new Date(effectiveDate) < staleCutoff;
  });
  const stalePipelineList = staleReferrals
    .map((r) => {
      const lastActivity = lastActivityMap.get(r._id.toString());
      const effectiveDate = lastActivity ?? r.updatedAt ?? r.createdAt;
      const effectiveDateObj = effectiveDate ? new Date(effectiveDate) : null;
      const daysSinceActivity = effectiveDateObj
        ? differenceInCalendarDays(now, effectiveDateObj)
        : 0;
      const agentId = r.assignedAgent?.toString() ?? null;
      const mcId = r.lender?.toString() ?? null;
      return {
        id: r._id.toString(),
        borrowerName: r.borrower?.name ?? 'Unknown',
        status: (r.status as string) ?? 'New Lead',
        agentName: agentId ? (agentNameMap.get(agentId) ?? null) : null,
        mcName: mcId ? (lenderNameMap.get(mcId) ?? null) : null,
        lastActivityAt: effectiveDateObj ? effectiveDateObj.toISOString() : null,
        daysSinceActivity
      };
    })
    .sort((a, b) => b.daysSinceActivity - a.daysSinceActivity);

  const lostReferralRows = (role === 'admin' ? lostReferrals : [])
    .map((referral) => ({
      referralId: referral._id.toString(),
      borrowerName: referral.borrower?.name?.trim() || 'Unnamed client',
      reasonLabel: getLostReasonLabel(referral.lostReason) ?? 'Reason not recorded',
      reasonInferred: referral.lostReasonSource === 'inferred',
      lostAt: new Date(lossDate(referral)).toISOString(),
      dateEstimated: referral.statusLastUpdated == null
    }))
    .sort((a, b) => b.lostAt.localeCompare(a.lostAt) || a.borrowerName.localeCompare(b.borrowerName));

  const terminatedDeals = terminatedWithinNetwork.map((payment) => ({
    id: payment._id.toString(),
    referralId: payment.referral._id.toString(),
    borrowerName: payment.referral.borrower?.name?.trim() || 'Unnamed client',
    reasonKey: payment.terminatedReason ?? 'unknown',
    reasonLabel: TERMINATED_REASON_LABELS[payment.terminatedReason ?? 'unknown'] ?? 'Unknown',
    lostReferralFeeCents: resolveTerminatedDealLostFeeCents(payment),
    terminationDateEstimated: payment.terminatedAt == null || Number.isNaN(new Date(payment.terminatedAt).getTime()),
    mcName: payment.referral?.lender
      ? lenderNameMap.get(payment.referral.lender.toString()) ?? 'Unassigned MC'
      : 'Unassigned MC',
    agentName: payment.referral?.assignedAgent
      ? agentNameMap.get(payment.referral.assignedAgent.toString()) ?? 'Unassigned Agent'
      : 'Unassigned Agent'
  }));

  const terminatedDealsSummary = {
    breakdown: reasonBreakdown(terminatedDeals),
    totalLostReferralFeeCents: terminatedDeals.reduce((sum, deal) => sum + deal.lostReferralFeeCents, 0),
    totalDeals: terminatedDeals.length,
    estimatedDateDeals: terminatedDeals.filter((deal) => deal.terminationDateEstimated).length,
    deals: terminatedDeals.sort((a, b) => b.lostReferralFeeCents - a.lostReferralFeeCents)
  };

  const preApprovalConversionTrend = monthlyReferrals.reduce(
    (acc, entry) => {
      acc.all.push({ key: entry.monthKey, label: entry.label, value: entry.conversionRate });
      acc.aha.push({ key: entry.monthKey, label: entry.label, value: entry.conversionRateAha });
      acc.ahaOos.push({ key: entry.monthKey, label: entry.label, value: entry.conversionRateAhaOos });
      return acc;
    },
    { all: [] as TrendPoint[], aha: [] as TrendPoint[], ahaOos: [] as TrendPoint[] }
  );

  const hasMonthlyActivity = (entry: (typeof monthlyReferrals)[number]) =>
    entry.totalReferrals > 0 ||
    entry.preApprovals > 0 ||
    entry.ahaPreApprovals > 0 ||
    entry.ahaOosPreApprovals > 0 ||
    entry.dealsClosed > 0 ||
    entry.revenueReceivedCents > 0;

  const preApprovalEntries = monthlyReferrals
    .filter(hasMonthlyActivity)
    .map((entry) => ({
      monthKey: entry.monthKey,
      label: entry.label,
      totalReferrals: entry.totalReferrals,
      ahaReferrals: entry.ahaReferrals,
      ahaOosReferrals: entry.ahaOosReferrals,
      preApprovals: entry.preApprovals,
      ahaPreApprovals: entry.ahaPreApprovals,
      ahaOosPreApprovals: entry.ahaOosPreApprovals,
      conversionRate: entry.conversionRate,
      conversionRateAha: entry.conversionRateAha,
      conversionRateAhaOos: entry.conversionRateAhaOos,
      updatedAt: entry.preApprovalsUpdatedAt
    }));

  // Period-over-period: compare against prior matching period per timeframe.
  let periodOverPeriod: {
    previous: { totalReferrals: number; dealsClosed: number; realizedRevenueCents: number; closeRate: number };
    current: { totalReferrals: number; dealsClosed: number; realizedRevenueCents: number; closeRate: number };
  } | null = null;
  const previousPeriodRange = getPreviousPeriodRange(timeframe);
  if (previousPeriodRange) {
    const { start: previousStart, end: previousEnd } = previousPeriodRange;
    const prevReferrals = referralsByNetwork.filter((r) => {
      const anchor = getReferralTimeframeAnchor(r);
      if (!anchor) return false;
      return anchor >= previousStart && anchor <= previousEnd;
    });
    const prevReferralIdSet = new Set(prevReferrals.map((r) => r._id.toString()));
    // C-4: cohort-align close rate — prior period's closed-deal count must be
    // referrals that were *created* in the prior window, not payments whose
    // metricDate happens to fall in the prior window.
    const prevCohortDealsClosed = referralCohortPayments.filter((payment) => {
      if (!isClosedDealEligible(payment)) return false;
      return prevReferralIdSet.has(payment.referral._id.toString());
    });
    // Previous-period deals closed use the same closing-date window as the card.
    const prevDealsClosedByClosingDate = paymentsByNetwork.filter(
      (payment) =>
        isClosedDealEligible(payment) &&
        isDealClosedInWindow(dealClosingDateInput(payment), previousStart, previousEnd)
    );
    const prevRealized = paymentsByNetwork.reduce((sum, payment) => {
      const receivedDate = resolvePaymentReceivedDate(payment);
      if (!receivedDate) return sum;
      if (receivedDate < previousStart || receivedDate > previousEnd) return sum;
      if (!isRevenueEligiblePayment(payment)) return sum;
      return sum + (payment.receivedAmountCents ?? 0);
    }, 0);
    periodOverPeriod = {
      previous: {
        totalReferrals: prevReferrals.length,
        dealsClosed: prevDealsClosedByClosingDate.length,
        realizedRevenueCents: prevRealized,
        closeRate: computeCohortCloseRate(prevCohortDealsClosed.length, prevReferrals.length)
      },
      current: {
        totalReferrals,
        dealsClosed: dealsClosedForSummary,
        realizedRevenueCents,
        closeRate: cohortCloseRateSummary
      }
    };
  }

  const timeframeResponse = {
    key: timeframe.key,
    label: timeframe.label,
    start: timeframe.start?.toISOString() ?? null,
    end: timeframe.end?.toISOString() ?? null
  };

  const responsePayload = {
    timeframe: timeframeResponse,
    permissions: {
      canViewGlobal: role === 'admin',
      role: role ?? null
    },
    main: {
      funnel: conversionFunnel,
      periodOverPeriod,
      ...(attachRateDebug ? { attachRateDebug } : {}),
      summary: {
        totalReferrals,
        contractsInTimeframe,
        contractsList,
        dealsClosed: dealsClosedForSummary,
        dealsClosedInTimeframe: dealsClosedInTimeframe.length,
        dealsUnderContract: dealsUnderContract.length,
        pendingClosings: pendingClosings.length,
        pendingClosingsThisMonth: pendingClosingsThisMonth.length,
        pendingClosingsNextMonth: pendingClosingsNextMonth.length,
        pendingClosingsList,
        pendingClosingsThisMonthList,
        pendingClosingsNextMonthList,
        expectedRevenueFromPendingClosingsCents,
        generatedRevenueList,
        closedNotPaidList,
        dealsClosedList,
        averageDaysClosedToPaidList,
        closeRate: cohortCloseRateSummary,
        cohortClosedDeals: channelCohortClosedDeals.length,
        revenueRealizationRatePercent:
          realizedRevenueCents + expectedRevenueCents > 0
            ? safePercent(realizedRevenueCents, realizedRevenueCents + expectedRevenueCents)
            : null,
        closedNotPaidPercentOfExpected:
          expectedRevenueCents > 0 ? safePercent(closedNotPaidCents, expectedRevenueCents) : null,
        afcDealsLost,
        afcDealsLostList,
        afcAttachRate,
        ahaDealsLost,
        ahaDealsLostList,
        ahaAttachRate,
        ahaOosDealsLost,
        ahaOosDealsLostList,
        ahaOosAttachRate,
        attachRates,
        currentPipeline,
        reportRevenue,
    activePipeline,
    expectedRevenueCents,
    realizedRevenueCents,
    generatedRevenueCents: generatedRevenueCentsForSummary,
    closedNotPaidCents,
    averageDaysNewLeadToContract,
    averageDaysClosedToPaid,
    averageClosedDealAmountCents,
    averageRevenuePerDealCents,
    totalVolumeClosedCents,
    averagePaAmountCents,
    averageReferralFeePaidCents,
    pipelineValueCents,
    lostReferrals: lostReferrals.length
  },
      trends: {
        revenue: mainTrends.map((entry) => ({ key: entry.key, label: entry.label, value: entry.revenueReceivedCents })),
        revenueGenerated: mainTrends.map((entry) => ({ key: entry.key, label: entry.label, value: entry.revenueGeneratedCents })),
        deals: mainTrends.map((entry) => ({ key: entry.key, label: entry.label, value: entry.dealsClosed })),
        closeRate: closeRateTrend,
        referrals: referralsTrend
      },
      revenueBySource,
      revenueByEndorser,
      revenueByState,
      referralRequestsBySource,
      referralRequestsByEndorser,
      referralRequestsByState,
      monthlyReferrals: monthlyReferrals.map((entry) => ({
        monthKey: entry.monthKey,
        label: entry.label,
        totalReferrals: entry.totalReferrals,
        ahaReferrals: entry.ahaReferrals,
        ahaOosReferrals: entry.ahaOosReferrals,
        preApprovals: entry.preApprovals,
        ahaPreApprovals: entry.ahaPreApprovals,
        ahaOosPreApprovals: entry.ahaOosPreApprovals,
        conversionRate: entry.conversionRate,
        conversionRateAha: entry.conversionRateAha,
        conversionRateAhaOos: entry.conversionRateAhaOos,
        updatedAt: entry.preApprovalsUpdatedAt
      })),
      preApprovalConversion: {
        trend: preApprovalConversionTrend,
        entries: preApprovalEntries
      },
      lostReferrals: { breakdown: reasonBreakdown(lostReferralRows), referrals: lostReferralRows },
      terminatedDeals: terminatedDealsSummary
    },
    mc: {
      requestTrend: mcRequestTrend,
      revenueLeaderboard: mcRevenueLeaderboard,
      closeRateLeaderboard: mcCloseRateLeaderboard,
      outsideLenderLossLeaderboard: mcOutsideLenderLossLeaderboard,
      requestLeaderboard: mcRequestLeaderboard,
      kpiLeaderboard: { rankedMcs: mcKpiLeaderboard },
      afcRiskCallList: mcAfcRiskCallList,
      stageOnTransferSummary,
      stageOnTransferDrilldown,
      pushbackSummary: {
        distinctDealsPushedBack: mcDistinctDealsPushedBack,
        totalPushbackEvents: mcTotalPushbackEvents,
        // M-15: divide only by events that actually carry measured days.
        averageDaysPushedBackPerEvent:
          mcTotalPushbackEventsWithDays > 0 ? mcTotalPushbackDays / mcTotalPushbackEventsWithDays : 0,
        pushbackRatePercent:
          mcEligibleDealsForPushbackInScope > 0
            ? (mcDistinctDealsPushedBack / mcEligibleDealsForPushbackInScope) * 100
            : 0,
        byMc: Array.from(mcPushbackStatsMap.entries())
          .filter(([id, stats]) => id !== 'unassigned' && stats.dealsWithPushback > 0 && isMcIncludedInLeaderboards(id))
          .map(([id, stats]) => {
            const totalDeals = mcEligibleDealsForPushbackRateMap.get(id) ?? 0;
            const pushbackRatePercent =
              totalDeals > 0 ? (stats.dealsWithPushback / totalDeals) * 100 : 0;
            return {
              id,
              name: lenderNameMap.get(id) ?? 'Unknown MC',
              dealsPushedBack: stats.dealsWithPushback,
              totalDeals,
              pushbackRatePercent
            };
          })
          .sort(
            (a, b) =>
              b.dealsPushedBack - a.dealsPushedBack ||
              b.pushbackRatePercent - a.pushbackRatePercent ||
              a.name.localeCompare(b.name) ||
              a.id.localeCompare(b.id)
          )
      }
    },
    agent: {
      averageCommissionCents: averageAgentCommissionCents,
      averageCommissionPercent: averageAgentCommissionPercent,
      averageReferralFeePercent,
      referralFeeSampleSize,
      commissionSampleSize: agentCommissionSampleSize,
      referralLeaderboard: agentReferralLeaderboard,
      closeRateLeaderboard: agentCloseRateLeaderboard,
      revenuePaid: agentRevenuePaid,
      revenueExpected: agentRevenueExpected,
      averageClosedDealAmount: agentAverageClosedDeal,
      netRevenue: agentNetRevenue,
      lostDeals: agentLostDeals,
      lostAttribution,
      agentCreatedMcAssignments: agentCreatedMcLeaderboard,
      ahaLeaderboards,
      ahaOosLeaderboards
    },
    admin: {
      slaAverages: {
        timeToFirstAgentAttemptHours: firstAttempts.length ? computeAverage(firstAttempts) : null,
        firstAttemptSampleSize: firstAttempts.length,
        firstAttemptsWithinTwoHours: firstAttempts.filter(hours => hours <= 2).length,
        timeToFirstAgentContactHours: timeToFirstContactAvg,
        timeToAssignmentHours: timeToAssignmentAvg,
        daysToContract: daysToContractAvg,
        daysToClose: daysToCloseAvg
      },
      averageDaysNewLeadToContract: adminAverageLeadToContract,
      averageDaysContractToClose: adminAverageContractToClose,
      totalReferrals: adminEligibleReferrals.length,
      assignedReferrals,
      unassignedReferrals,
      assignmentRate,
      firstContactWithin24HoursRate,
      firstContactWithin24HoursCount,
      firstContactSampleSize: firstContactRecords.length,
      overdueTaskCount,
      dueTodayTaskCount,
      completedInTimeframeCount,
      onTimeTaskCompletionCount,
      onTimeTaskCompletionSampleSize,
      totalOpenTasks,
      taskActivityTrend,
      missingAttributionReferrals,
      stalePipelineCount: staleReferrals.length,
      stalePipelineList
    }
  };

  const durationMs = Date.now() - requestStartedAt;
  const response = NextResponse.json(responsePayload);
  response.headers.set('server-timing', `dashboard;dur=${durationMs}`);
  if (durationMs > 5_000) {
    console.warn(
      `[dashboard] slow response: ${durationMs}ms role=${role ?? 'unknown'} timeframe=${timeframe.key} network=${serializeNetworkList(Array.from(context.networkFilter ?? []))}`
    );
  }
  return response;
}
