import { createHash } from 'crypto';
import { z } from 'zod';

import { formatClosingDate } from '@/lib/closing-day';
import type { SurveyDeal, SurveyRecipient, SurveyRecipientRole } from '@/lib/survey-invitations';

type Contact = { name?: string; email?: string };
type Participant = Contact & { _id: unknown; ahaDesignation?: string | null };
type Side = 'buy' | 'sell';

export interface SurveyReferral {
  _id: unknown;
  origin?: string;
  status?: string;
  clientType?: string;
  sellStatus?: string;
  buyStatus?: string;
  assignedAgent?: Participant | null;
  sellSideAgent?: Participant | null;
  buySideAgent?: Participant | null;
  lender?: Participant | null;
  borrower?: Contact | null;
  surveySkips?: { dealId: string; skippedAt: Date }[];
}

export interface SurveyPayment {
  _id: unknown;
  agentId?: Participant | null;
  side?: Side;
  status: string;
  propertyAddress?: string;
  usedAfc?: boolean;
  usedAfcAtClosing?: boolean | null;
  usedAssignedAgent?: boolean;
  agentAttribution?: string;
  closingDate?: Date | null;
  terminatedAt?: Date | null;
}

export interface SurveyHistory {
  _id: unknown;
  type: 'agent' | 'lender' | 'survey';
  paymentId?: unknown;
  otherPaymentId?: unknown;
  inviteKey?: string;
  createdAt: Date;
  sentAt?: Date | null;
  submittedAt?: Date | null;
  sendingAt?: Date | null;
  submitted: boolean;
  sendCount?: number;
  includeAgent?: boolean;
  includeOtherAgent?: boolean;
  includeMc?: boolean;
  recipientEmail?: string;
  expiresAt: Date;
}

export const invitationKey = (referralId: string, id: string, role: SurveyRecipientRole) =>
  `${referralId.toLowerCase()}:${id}:${role}`;

const emailAddress = z.string().email();
const isPending = (row: SurveyHistory) => Boolean(
  row.sendingAt && row.sendingAt.getTime() > Date.now() - 5 * 60_000,
);

export function surveyOptions(
  referral: SurveyReferral,
  payments: SurveyPayment[],
  history: SurveyHistory[],
) {
  const options: {
    deal: SurveyDeal;
    paymentId: string | null;
    agentId: string | null;
    otherAgentId: string | null;
    mcId: string | null;
    previous: Partial<Record<SurveyRecipientRole, SurveyHistory>>;
  }[] = [];
  if (referral.origin === 'agent' || referral.assignedAgent?.ahaDesignation === 'AGIT') return options;
  const referralId = String(referral._id);
  const clientName = referral.borrower?.name?.trim() || 'Client';
  const sideFor = (p: SurveyPayment): Side => referral.clientType === 'Seller' ? 'sell' : p.side ?? 'buy';

  const isClosed = (p: SurveyPayment) => ['closed', 'payment_sent', 'paid'].includes(p.status);
  const skipFor = (id: string) => referral.surveySkips?.find((entry) => entry.dealId === id)?.skippedAt;
  function participant(side: Side, payment?: SurveyPayment) {
    const assigned = side === 'buy' ? referral.buySideAgent : referral.sellSideAgent;
    // For a client who chose another agent, ask about our introduction, never the outside agent.
    const outside = payment?.usedAssignedAgent === false || payment?.agentAttribution === 'OUTSIDE_AGENT';
    const notUsed = !!payment && isClosed(payment) && outside;
    const fallback = referral.clientType === 'Both' ? undefined : referral.assignedAgent;
    const person = outside ? assigned ?? fallback ?? payment?.agentId : payment?.agentId ?? assigned ?? fallback;
    const excluded = [assigned, payment?.agentId, person].some((entry) => entry?.ahaDesignation === 'AGIT');
    const eligible = !payment || notUsed || (payment.usedAssignedAgent === true && !outside);
    return { side, excluded, person: eligible ? person : null, notUsed };
  }

  function add(side: Side, payment?: SurveyPayment, sale?: SurveyPayment) {
    const paymentId = payment ? String(payment._id) : null;
    const id = paymentId ?? `lost-${side}`;
    const unsuccessful = !payment || payment.status === 'terminated';
    const first = participant(side, payment);
    const second = sale && participant('sell', sale);
    if (first.excluded || second?.excluded) return;
    const sameAgent = first.person && second?.person && (
      String(first.person._id) === String(second.person._id) ||
      (!!first.person.email?.trim() && first.person.email.trim().toLowerCase() === second.person.email?.trim().toLowerCase())
    );
    const primary = second && (!first.person || (sameAgent && first.notUsed && !second.notUsed)) ? second : first;
    const secondary = !sameAgent && primary === first ? second : undefined;
    const agent = primary.person;
    const otherAgent = secondary?.person;
    const agentId = agent?._id ? String(agent._id) : null;
    const otherAgentId = otherAgent?._id ? String(otherAgent._id) : null;
    const financing = payment?.usedAfcAtClosing ?? payment?.usedAfc;
    const mcNotUsed = !!referral.lender && side === 'buy' && !unsuccessful && financing === false;
    const mcId = side === 'buy' && (!payment || financing === true || mcNotUsed) && referral.lender?._id
      ? String(referral.lender._id) : null;
    if (!agentId && !otherAgentId && !mcId) return;
    const activeAgent = !!agentId && !primary.notUsed;
    const activeOtherAgent = !!otherAgentId && !secondary?.notUsed;
    const activeMc = !!mcId && !mcNotUsed;
    const recipients: SurveyRecipient[] = [];
    const previous: Partial<Record<SurveyRecipientRole, SurveyHistory>> = {};
    const addRecipient = (role: SurveyRecipientRole, contact?: Contact | null) => {
      const key = invitationKey(referralId, id, role);
      // Legacy invitations stored the person being rated in "type".
      const rows = history.filter((entry) => entry.type === 'survey'
        ? entry.inviteKey === key
        : paymentId && String(entry.paymentId) === paymentId &&
          (entry.type === 'lender' ? 'agent' : 'client') === role);
      const prior = rows.find((row) => row.submitted) ?? rows.find(isPending) ?? rows[0];
      if (prior) previous[role] = prior;
      const email = contact?.email?.trim() ?? '';
      const client = role === 'client';
      const canRateAgent = role !== 'agent' && (client ? !!agentId : activeAgent);
      const canRateOther = role !== 'otherAgent' && (client ? !!otherAgentId : activeOtherAgent);
      const canRateMc = role !== 'mc' && (client ? !!mcId : activeMc);
      const sentAt = prior?.type === 'survey' ? prior.sentAt : prior?.createdAt;
      const submittedAt = prior?.submitted ? prior.submittedAt ?? sentAt ?? prior.createdAt : null;
      const disabledReason = prior?.submitted ? 'Completed'
        : prior && isPending(prior) ? 'Sending…'
        : rows.length > 1 ? 'Multiple invitations already exist'
        : !emailAddress.safeParse(email).success ? 'Add a valid email address first' : null;
      recipients.push({
        role, name: contact?.name?.trim() || (role === 'client' ? 'Client' : role === 'mc' ? 'MC' : 'Agent'),
        email, disabledReason,
        // The previous choice is the default on resend. A client can still be
        // asked about either current participant by an explicit admin selection.
        includeAgent: canRateAgent && (!client || prior?.includeAgent !== false),
        includeOtherAgent: canRateOther && (!client || prior?.includeOtherAgent !== false),
        includeMc: canRateMc && (!client || (prior?.includeMc !== false && prior?.type !== 'agent')),
        lastSentTo: sentAt ? prior?.recipientEmail ?? null : null,
        sending: !!prior && isPending(prior),
        sentAt: sentAt?.toISOString() ?? null,
        submittedAt: submittedAt?.toISOString() ?? null,
        expired: !!sentAt && !submittedAt && prior.expiresAt.getTime() <= Date.now(),
        sendCount: prior?.sendCount ?? (sentAt ? 1 : 0),
      });
    };
    if (activeAgent && (activeOtherAgent || activeMc)) addRecipient('agent', agent);
    if (activeOtherAgent && (activeAgent || activeMc)) addRecipient('otherAgent', otherAgent);
    if (activeMc && (activeAgent || activeOtherAgent)) addRecipient('mc', referral.lender);
    addRecipient('client', referral.borrower);
    const date = unsuccessful ? payment?.terminatedAt : payment?.closingDate;
    const summary = {
      id, clientName, recipients,
      skippedAt: skipFor(id)?.toISOString() ?? null,
      pendingOtherSide: referral.clientType === 'Both' && !sale && !unsuccessful &&
        payments.some((entry) => sideFor(entry) !== side && !isClosed(entry) && entry.status !== 'terminated'),
      otherPaymentId: sale ? String(sale._id) : undefined,
      agentSide: sameAgent && first.notUsed === second?.notUsed ? 'both' as const : primary.side,
      otherAgentSide: otherAgentId ? secondary?.side : undefined,
      agentNotUsed: !!agentId && primary.notUsed,
      otherAgentNotUsed: !!otherAgentId && !!secondary?.notUsed,
      mcNotUsed,
      otherAgentName: otherAgentId ? otherAgent?.name?.trim() || 'your listing agent' : null,
      agentName: agentId ? agent?.name?.trim() || 'your agent' : null,
      mcName: mcId ? referral.lender?.name?.trim() || 'your mortgage consultant' : null,
      label: [
        sale ? 'Purchase & sale' : side === 'buy' ? 'Purchase' : 'Sale',
        !payment ? 'Lost' : unsuccessful ? 'Terminated' : 'Closed',
        payment?.propertyAddress,
        sale?.propertyAddress,
        !sale && date && formatClosingDate(date),
      ].filter(Boolean).join(' · '),
    };
    // Refuse a stale selection if someone has changed the participants or already sent a survey.
    const version = createHash('sha256').update(JSON.stringify([agentId, otherAgentId, mcId, summary])).digest('hex');
    options.push({
      deal: {
        ...summary, version, outcome: unsuccessful ? 'unsuccessful' : 'closed',
        stage: !payment ? 'lost' : unsuccessful ? 'terminated' : 'closed',
      },
      agentId, otherAgentId, mcId, paymentId, previous,
    });
  }

  // Combine a single closed purchase and sale. Never silently repurpose an
  // invitation already sent for only one deal or merge ambiguous repeat deals.
  const closed = payments.filter(isClosed);
  const buy = closed.find((row) => sideFor(row) === 'buy');
  const sale = closed.find((row) => sideFor(row) === 'sell');
  const paired = new Set<SurveyPayment>();
  if (referral.clientType === 'Both' && buy && sale && closed.length === 2 &&
      !participant('buy', buy).excluded && !participant('sell', sale).excluded) {
    const buyId = String(buy._id);
    const saleId = String(sale._id);
    const separateHistory = history.some((entry) =>
      [buyId, saleId].includes(String(entry.paymentId)) && !entry.otherPaymentId);
    if (!separateHistory && skipFor(buyId)?.getTime() === skipFor(saleId)?.getTime()) {
      add('buy', buy, sale);
      paired.add(buy);
      paired.add(sale);
    }
  }
  for (const payment of payments) {
    if (!paired.has(payment) && (isClosed(payment) || payment.status === 'terminated')) add(sideFor(payment), payment);
  }
  // Some referrals are lost before a deal is created. Never fabricate a payment for them.
  const sides: Side[] = referral.clientType === 'Both' ? ['buy', 'sell']
    : [referral.clientType === 'Seller' ? 'sell' : 'buy'];
  for (const side of sides) {
    const sideStatus = side === 'buy' ? referral.buyStatus : referral.sellStatus;
    const lost = sides.length === 1 ? referral.status === 'Lost' : sideStatus === 'Lost';
    if (lost && !payments.some((payment) => sideFor(payment) === side)) add(side);
  }
  return options;
}

export type SurveyOption = ReturnType<typeof surveyOptions>[number];
