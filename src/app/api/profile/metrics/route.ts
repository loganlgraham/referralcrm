import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { getCurrentSession } from '@/lib/auth';
import { Referral, ReferralDocument } from '@/models/referral';
import { Payment } from '@/models/payment';
import { Agent } from '@/models/agent';
import { DEFAULT_REFERRAL_FEE_BPS } from '@/constants/referrals';
import { isAttributableLoss } from '@/lib/server/lost-attribution';
import { isDealClosedInWindow } from '@/lib/server/dashboard-math';
import { getReferralTimeframeAnchor, isWithinTimeframe, parseTimeframe } from '@/lib/server/dashboard/timeframe';
import { getPaymentAgentId, type PaymentAgentSlots, type ReferralAgentSlots } from '@/lib/server/referral-designation';

type MetricReferral = ReferralAgentSlots & {
  _id: { toString(): string };
  deletedAt?: Date | null;
  createdAt?: Date;
  referralDate?: Date | null;
  sla?: { timeToFirstAgentContactHours?: number | null };
  referralFeeBasisPoints?: number | null;
};

type MetricPayment = PaymentAgentSlots & {
  referral: MetricReferral;
  status: string;
  usedAssignedAgent?: boolean | null;
  agentAttribution?: string | null;
  closingDate?: Date | string | null;
  paidDate?: Date;
  invoiceDate?: Date;
  updatedAt?: Date;
  createdAt?: Date;
  receivedAmountCents?: number;
  expectedAmountCents?: number;
  referralFeeBasisPoints?: number | null;
};

const CLOSED_DEAL_STATUSES = new Set(['closed', 'payment_sent', 'paid']);

function referralHasAgent(referral: MetricReferral, agentId: string): boolean {
  return [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent]
    .some((id) => id?.toString() === agentId);
}

function resolveMetricDate(payment: MetricPayment): Date {
  if (payment.status === 'paid' && payment.paidDate) {
    return new Date(payment.paidDate);
  }
  if (payment.invoiceDate) {
    return new Date(payment.invoiceDate);
  }
  return new Date(payment.updatedAt ?? payment.createdAt ?? new Date());
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const timeframe = parseTimeframe(
    request.nextUrl.searchParams.get('timeframe'),
    request.nextUrl.searchParams.get('start'),
    request.nextUrl.searchParams.get('end')
  );
  const timeframeBounds = {
    ...(timeframe.start ? { $gte: timeframe.start } : {}),
    ...(timeframe.end ? { $lte: timeframe.end } : {})
  };
  await connectMongo();
  const session = await getCurrentSession();

  if (!session) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const role = session.user?.role ?? null;
  const userId = session.user?.id ?? null;
  if (!userId || role !== 'agent') {
    return NextResponse.json({ role, metrics: null, timeframeLabel: timeframe.label });
  }

  const agent = await Agent.findOne({ userId }).select('_id npsScore');
  if (!agent) {
    return NextResponse.json({ role, metrics: null, timeframeLabel: timeframe.label });
  }

  const agentId = agent._id.toString();
  const agentData = agent.toObject();
  const agentProfile = {
    npsScore: typeof agentData.npsScore === 'number' ? agentData.npsScore : null
  };

  const [referralCandidates, paymentCandidates] = await Promise.all([
    Referral.find({
      deletedAt: null,
      $or: [
        { assignedAgent: agent._id },
        { buySideAgent: agent._id },
        { sellSideAgent: agent._id }
      ]
    })
      .select('createdAt referralDate deletedAt clientType dealSide assignedAgent buySideAgent sellSideAgent status sla.timeToFirstAgentContactHours')
      .lean<MetricReferral[]>(),
    Payment.aggregate<MetricPayment>([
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
          'referral.deletedAt': null,
          $or: [
            { agentId: agent._id },
            { 'referral.assignedAgent': agent._id },
            { 'referral.buySideAgent': agent._id },
            { 'referral.sellSideAgent': agent._id }
          ]
        }
      }
    ])
  ]);

  const payments = paymentCandidates.filter(
    (payment) => !payment.referral.deletedAt && getPaymentAgentId(payment) === agentId
  );
  // Keep cohort membership independent of whether a referral has a closed deal.
  const referrals = referralCandidates.filter(
    (referral) => !referral.deletedAt && referralHasAgent(referral, agentId) &&
      isWithinTimeframe(getReferralTimeframeAnchor(referral), timeframe)
  );
  const cohortReferralIds = new Set(referrals.map((referral) => referral._id.toString()));

  const lostReferrals = await Referral.find<{ lostAssignments?: ReferralDocument['lostAssignments'] }>({
    deletedAt: null,
    lostAssignments: {
      $elemMatch: {
        agent: agent._id,
        ...(timeframe.start || timeframe.end ? { lostAt: timeframeBounds } : {})
      }
    }
  })
    .select('lostAssignments')
    .lean();

  const lostStatusMatch: Record<string, unknown> = {
    deletedAt: null,
    assignedAgent: agent._id,
    status: 'Lost'
  };

  if (timeframe.start || timeframe.end) {
    const updatedAtMatch: Record<string, Date> = {};
    if (timeframe.start) {
      updatedAtMatch.$gte = timeframe.start;
    }
    if (timeframe.end) {
      updatedAtMatch.$lte = timeframe.end;
    }
    lostStatusMatch.statusLastUpdated = updatedAtMatch;
  }

  const lostStatusReferrals = await Referral.find(lostStatusMatch)
    .select('status lostReason statusLastUpdated')
    .lean<{ status?: string | null; lostReason?: string | null; statusLastUpdated?: Date }[]>();

  const paymentsWithMetric = payments
    .map((payment) => ({
      ...payment,
      metricDate: resolveMetricDate(payment)
    }))
    .filter((payment) => isWithinTimeframe(payment.metricDate, timeframe));

  const totalReferrals = referrals.length;
  const eligibleClosedDeals = payments.filter((payment) =>
    CLOSED_DEAL_STATUSES.has(payment.status) &&
    payment.usedAssignedAgent === true &&
    payment.agentAttribution !== 'OUTSIDE_AGENT'
  );
  const dealsClosed = eligibleClosedDeals.filter(
    (payment) => isDealClosedInWindow(payment, timeframe.start, timeframe.end)
  );
  const cohortClosedDeals = eligibleClosedDeals.filter(
    (payment) => cohortReferralIds.has(payment.referral._id.toString())
  );
  const dealsUnderContract = paymentsWithMetric.filter((payment) =>
    [
      'under_contract',
      'past_inspection',
      'past_appraisal',
      'clear_to_close',
    ].includes(payment.status)
  );
  const closeRate = totalReferrals === 0 ? 0 : (cohortClosedDeals.length / totalReferrals) * 100;

  const revenueRealizedCents = paymentsWithMetric.reduce((sum, payment) => sum + (payment.receivedAmountCents ?? 0), 0);
  const revenueExpectedCents = paymentsWithMetric.reduce((sum, payment) => {
    if (
      payment.status === 'closed' ||
      payment.status === 'paid' ||
      payment.status === 'payment_sent' ||
      payment.status === 'clear_to_close' ||
      payment.status === 'past_appraisal' ||
      payment.status === 'past_inspection' ||
      payment.status === 'under_contract'
    ) {
      return sum + (payment.expectedAmountCents ?? 0);
    }
    return sum;
  }, 0);

  const averageCommissionCents = (() => {
    const commissions = paymentsWithMetric
      .filter((payment) => (payment.receivedAmountCents ?? 0) > 0)
      .map((payment) => payment.receivedAmountCents ?? 0);
    if (!commissions.length) return 0;
    const total = commissions.reduce((sum, value) => sum + value, 0);
    return Math.round(total / commissions.length);
  })();

  const lostReferralsCount = lostReferrals.reduce((count, referral) => {
    type LostAssignment = NonNullable<ReferralDocument['lostAssignments']>[number];

    const matches = (referral.lostAssignments ?? []).filter(
      (lost: LostAssignment) =>
        lost.agent?.toString() === agent._id.toString() &&
        isWithinTimeframe(lost.lostAt, timeframe)
    );
    return count + matches.length;
  }, 0);

  // Losses that happened before the agent could reach the borrower are reported
  // separately rather than counted against them.
  const lostStatusCount = lostStatusReferrals.filter((referral) => isAttributableLoss(referral)).length;
  const unattributableLostCount = lostStatusReferrals.length - lostStatusCount;

  const { totalAgentRevenueCents, referralFeesPaidCents } = paymentsWithMetric.reduce(
    (acc, payment) => {
      const baseAmount = payment.receivedAmountCents ?? payment.expectedAmountCents ?? 0;
      const referralFeeBasisPoints =
        payment.referralFeeBasisPoints ??
        payment.referral?.referralFeeBasisPoints ??
        DEFAULT_REFERRAL_FEE_BPS;
      const referralFeeCents = Math.round(baseAmount * (referralFeeBasisPoints ?? 0) * 0.0001);
      acc.totalAgentRevenueCents += baseAmount - referralFeeCents;
      acc.referralFeesPaidCents += referralFeeCents;
      return acc;
    },
    { totalAgentRevenueCents: 0, referralFeesPaidCents: 0 }
  );

  const responseSamples = referrals
    .map((referral) => referral.sla?.timeToFirstAgentContactHours ?? null)
    .filter((value): value is number => value != null);

  const avgResponseHours = responseSamples.length
    ? responseSamples.reduce((sum, value) => sum + value, 0) / responseSamples.length
    : null;

  const metrics = {
    totalReferrals,
    dealsClosed: dealsClosed.length,
    activePipeline: dealsUnderContract.length,
    closeRate,
    revenueRealizedCents,
    revenueExpectedCents,
    averageCommissionCents,
    lostReferrals: lostReferralsCount + lostStatusCount,
    unattributableLostReferrals: unattributableLostCount,
    totalAgentRevenueCents,
    referralFeesPaidCents,
    avgResponseHours,
    npsScore: agentProfile?.npsScore ?? null
  };

  return NextResponse.json({ role, metrics, timeframeLabel: timeframe.label });
}
