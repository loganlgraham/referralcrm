import { addDays, format, parseISO } from 'date-fns';
import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';
import { Types } from 'mongoose';

import { DEAL_STATUS_LABELS, type DealStatus } from '@/constants/deals';
import type { DashboardReportMetricId, NetworkFilter } from '@/lib/dashboard-report-config';
import type { ReportRow, ReportSection } from '@/lib/server/dashboard-report';
import { getPaymentAgentDesignation, getReferralDesignation, type NetworkDesignation, type ReferralAgentSlots } from '@/lib/server/referral-designation';
import { pickPrimarySideForReferral } from '@/lib/server/referral-sides';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

const REPORT_TIME_ZONE = 'America/Denver';
const APP_ORIGIN = 'https://referrio.app';
const ACTIVE_STATUSES: DealStatus[] = ['under_contract', 'past_inspection', 'past_appraisal', 'clear_to_close'];
const CLOSED_STATUSES: DealStatus[] = ['closed', 'payment_sent', 'paid'];
const OVERDUE_MIN_CALENDAR_DAYS = 7;

type OperationalPayment = {
  _id: Types.ObjectId;
  referralId: Types.ObjectId;
  status: DealStatus;
  closingDate?: Date | string | null;
  expectedAmountCents?: number | null;
  receivedAmountCents?: number | null;
  referralFeeBasisPoints?: number | null;
  agentAttribution?: string | null;
  usedAssignedAgent?: boolean | null;
  agentId?: Types.ObjectId | null;
  propertyAddress?: string | null;
  side?: 'buy' | 'sell' | null;
};

type OperationalReferral = ReferralAgentSlots & {
  _id: Types.ObjectId;
  borrower?: { name?: string | null };
  assignedAgent?: Types.ObjectId | null;
  buySideAgent?: Types.ObjectId | null;
  sellSideAgent?: Types.ObjectId | null;
  origin?: string | null;
  endorser?: string | null;
  clientType?: string | null;
  dealSide?: 'buy' | 'sell' | null;
};

type OperationalAgent = {
  _id: Types.ObjectId;
  name?: string | null;
  ahaDesignation?: NetworkDesignation | null;
};

type OperationalEntry = {
  payment: OperationalPayment;
  referral: OperationalReferral;
  closingDay: string;
  agentName: string;
  designation: NetworkDesignation | null;
};

/** Date-only imports use midnight UTC; preserve their written calendar date. */
export function operationalClosingDay(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0) {
    return date.toISOString().slice(0, 10);
  }
  return formatInTimeZone(date, REPORT_TIME_ZONE, 'yyyy-MM-dd');
}

export function outstandingReferralFeeCents(payment: Pick<OperationalPayment,
  'expectedAmountCents' | 'receivedAmountCents' | 'referralFeeBasisPoints' | 'usedAssignedAgent' | 'agentAttribution'
>): number {
  if (payment.referralFeeBasisPoints === 0 || payment.usedAssignedAgent === false || payment.agentAttribution === 'OUTSIDE_AGENT') {
    return 0;
  }
  return Math.max((payment.expectedAmountCents ?? 0) - (payment.receivedAmountCents ?? 0), 0);
}

function formatMoney(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

function formatDay(day: string): string {
  return format(parseISO(day), 'MMM d, yyyy');
}

function agentDescription(entry: OperationalEntry): string {
  const designation = entry.designation === 'AHA_OOS' ? 'AHA OOS' : entry.designation ?? 'No designation';
  return `Agent: ${entry.agentName} (${designation})`;
}

function dealLinks(entry: OperationalEntry): NonNullable<ReportRow['links']> {
  const referralUrl = `${APP_ORIGIN}/referrals/${entry.referral._id.toString()}`;
  return [
    { label: 'View deal', url: `${referralUrl}#deal-${entry.payment._id.toString()}` },
    { label: 'View referral', url: referralUrl }
  ];
}

function dealLabel(entry: OperationalEntry): string {
  return [entry.referral.borrower?.name || 'Unnamed client', entry.payment.propertyAddress].filter(Boolean).join(' · ');
}

export async function buildOperationalReportSections({
  metrics,
  network = 'ALL',
  upcomingClosingDays = 7,
  now = new Date()
}: {
  metrics: DashboardReportMetricId[];
  network?: NetworkFilter;
  upcomingClosingDays?: number;
  now?: Date;
}): Promise<ReportSection[]> {
  const includeOverdue = metrics.includes('overduePayments');
  const includeUpcoming = metrics.includes('upcomingClosings');
  if (!includeOverdue && !includeUpcoming) return [];

  const days = Number.isInteger(upcomingClosingDays) && upcomingClosingDays >= 1 && upcomingClosingDays <= 90
    ? upcomingClosingDays
    : 7;
  const today = formatInTimeZone(now, REPORT_TIME_ZONE, 'yyyy-MM-dd');
  // A seven-day window includes today and the following six calendar days.
  const lastDay = format(addDays(parseISO(today), days - 1), 'yyyy-MM-dd');
  const afterLastDay = format(addDays(parseISO(lastDay), 1), 'yyyy-MM-dd');
  const statuses = [...(includeOverdue ? CLOSED_STATUSES : []), ...(includeUpcoming ? ACTIVE_STATUSES : [])];
  const dateFilter: { $lt: Date; $gte?: Date } = {
    $lt: zonedTimeToUtc(`${includeUpcoming ? afterLastDay : today}T00:00:00`, REPORT_TIME_ZONE)
  };
  // Include date-only UTC imports as well as actual local-midnight dates.
  if (!includeOverdue) dateFilter.$gte = new Date(`${today}T00:00:00Z`);

  const payments = await Payment.find({ status: { $in: statuses }, closingDate: dateFilter })
    .select('_id referralId status closingDate expectedAmountCents receivedAmountCents referralFeeBasisPoints agentAttribution usedAssignedAgent agentId propertyAddress side')
    .lean<OperationalPayment[]>();
  const referralIds = Array.from(new Set(payments.map((payment) => payment.referralId.toString())));
  const referrals = referralIds.length > 0
    ? await Referral.find({ _id: { $in: referralIds.map((id) => new Types.ObjectId(id)) }, deletedAt: null })
      .select('_id borrower.name assignedAgent buySideAgent sellSideAgent origin endorser clientType dealSide inboundEmail ahaBucket org')
      .lean<OperationalReferral[]>()
    : [];
  const referralMap = new Map(referrals.map((referral) => [referral._id.toString(), referral]));
  const agentIds = Array.from(new Set([
    ...payments.map((payment) => payment.agentId?.toString()),
    ...referrals.flatMap((referral) => [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent]
      .map((id) => id?.toString()))
  ].filter((id): id is string => Boolean(id))));
  const agents = agentIds.length > 0
    ? await Agent.find({ _id: { $in: agentIds.map((id) => new Types.ObjectId(id)) } })
      .select('_id name ahaDesignation')
      .lean<OperationalAgent[]>()
    : [];
  const agentMap = new Map(agents.map((agent) => [agent._id.toString(), agent]));
  const designationMap = new Map(agents.map((agent) => [agent._id.toString(), agent.ahaDesignation ?? null]));

  const entries = payments.flatMap<OperationalEntry>((payment) => {
    const referral = referralMap.get(payment.referralId.toString());
    const closingDay = operationalClosingDay(payment.closingDate);
    if (!referral || !closingDay) return [];
    const referralChannel = getReferralDesignation(referral, designationMap);
    if (network !== 'ALL' && referralChannel !== network) return [];
    const designation = getPaymentAgentDesignation({ ...payment, referral }, designationMap);
    const agentId = payment.agentId ?? referral.assignedAgent;
    return [{
      payment,
      referral,
      closingDay,
      designation,
      agentName: agentId ? agentMap.get(agentId.toString())?.name || 'Unknown agent' : 'Unassigned agent'
    }];
  }).sort((a, b) => a.closingDay.localeCompare(b.closingDay) || dealLabel(a).localeCompare(dealLabel(b)));

  const sections: ReportSection[] = [];
  if (includeOverdue) {
    const latestOverdueClosingDay = format(addDays(parseISO(today), -OVERDUE_MIN_CALENDAR_DAYS), 'yyyy-MM-dd');
    const overdue = entries.filter((entry) =>
      CLOSED_STATUSES.includes(entry.payment.status) &&
      entry.closingDay <= latestOverdueClosingDay &&
      entry.referral.origin !== 'agent' &&
      entry.referral.endorser?.trim().toLowerCase() !== 'glenn beck' &&
      entry.designation !== 'AGIT' &&
      outstandingReferralFeeCents(entry.payment) > 0
    );
    const total = overdue.reduce((sum, entry) => sum + outstandingReferralFeeCents(entry.payment), 0);
    sections.push({
      id: 'overduePayments',
      title: 'Overdue referral fee payments',
      windowLabel: `As of ${formatDay(today)} · Closed at least ${OVERDUE_MIN_CALENDAR_DAYS} days ago · Any unpaid balance`,
      emptyMessage: overdue.length === 0 ? `No unpaid referral fees on deals closed at least ${OVERDUE_MIN_CALENDAR_DAYS} days ago.` : undefined,
      rows: overdue.length === 0 ? [] : [
        { label: `${overdue.length} deal${overdue.length === 1 ? '' : 's'} with unpaid fees`, value: `${formatMoney(total)} outstanding` },
        ...overdue.map((entry): ReportRow => {
          const daysSinceClosing = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${entry.closingDay}T00:00:00Z`)) / 86_400_000);
          return {
            label: dealLabel(entry),
            value: `${formatMoney(outstandingReferralFeeCents(entry.payment))} outstanding`,
            description: `Closed ${formatDay(entry.closingDay)} · ${daysSinceClosing} day${daysSinceClosing === 1 ? '' : 's'} since closing · ${DEAL_STATUS_LABELS[entry.payment.status]} · ${agentDescription(entry)}`,
            links: dealLinks(entry)
          };
        })
      ]
    });
  }

  if (includeUpcoming) {
    const upcoming = entries.filter((entry) => ACTIVE_STATUSES.includes(entry.payment.status) && entry.closingDay >= today && entry.closingDay <= lastDay);
    sections.push({
      id: 'upcomingClosings',
      title: 'Upcoming closings',
      windowLabel: `Next ${days} day${days === 1 ? '' : 's'}, including today · ${formatDay(today)} – ${formatDay(lastDay)}`,
      emptyMessage: upcoming.length === 0 ? 'No upcoming closings in this window.' : undefined,
      rows: upcoming.length === 0 ? [] : [
        { label: 'Upcoming closings', value: String(upcoming.length) },
        ...upcoming.map((entry): ReportRow => ({
          label: dealLabel(entry),
          value: formatDay(entry.closingDay),
          description: `${agentDescription(entry)} · ${(entry.payment.side ?? pickPrimarySideForReferral(entry.referral)) === 'sell' ? 'Sell-side' : 'Buy-side'} · ${DEAL_STATUS_LABELS[entry.payment.status]}`,
          links: dealLinks(entry)
        }))
      ]
    });
  }

  return sections;
}
