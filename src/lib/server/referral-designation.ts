/**
 * Shared designation resolvers used by the dashboard API, email reports, and
 * any other surface that must agree on how a referral/payment maps to
 * AHA / AHA_OOS / AGIT / null. Having a single module prevents the live
 * dashboard and the email report from drifting (C-13).
 */

import { mailboxRoute, type RoutingSource } from '@/lib/referral-routing';
import { resolveDealSideForMetrics } from '@/lib/server/referral-sides';

export type NetworkDesignation = 'AHA' | 'AHA_OOS' | 'AGIT';

export type ReferralAgentSlots = {
  inboundEmail?: RoutingSource['inboundEmail'];
  origin?: string | null;
  assignedAgent?: { toString(): string } | null | undefined;
  buySideAgent?: { toString(): string } | null | undefined;
  sellSideAgent?: { toString(): string } | null | undefined;
  ahaBucket?: 'AHA' | 'AHA_OOS' | null | undefined;
  org?: string | null | undefined;
  clientType?: string | null;
  dealSide?: string | null;
};

export type PaymentAgentSlots = {
  agentId?: { toString(): string } | null | undefined;
  side?: string | null;
  referral?: ReferralAgentSlots | null;
};

function getIntakeDesignation(referral: ReferralAgentSlots): NetworkDesignation | null {
  if (referral.inboundEmail) return mailboxRoute(referral);
  if (referral.origin) return null;
  if (referral.ahaBucket === 'AHA_OOS') return 'AHA_OOS';
  if (referral.ahaBucket === 'AHA' || referral.org === 'AHA') return 'AHA';
  return null;
}

/** Reporting follows the assigned agent, with the intake mailbox as a fallback. */
export function getReferralDesignation(
  referral: ReferralAgentSlots,
  designationMap: Map<string, NetworkDesignation | null>
): NetworkDesignation | null {
  const slots = [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent];
  for (const id of slots) {
    if (!id) continue;
    const designation = designationMap.get(id.toString());
    if (designation) return designation;
  }

  return getIntakeDesignation(referral);
}

function paymentAgentSlots(payment: PaymentAgentSlots) {
  const referral = payment.referral;
  // Legacy single-sided referrals can retain a stale/default dealSide. An
  // explicit payment side still wins, but client type resolves missing sides.
  const referralSide = referral?.clientType === 'Seller'
    ? 'sell'
    : referral?.clientType === 'Buyer'
      ? 'buy'
      : referral?.dealSide;
  const side = resolveDealSideForMetrics(payment.side, referralSide, referral?.clientType);
  const sideAgent = side === 'buy' ? referral?.buySideAgent : side === 'sell' ? referral?.sellSideAgent : null;
  return [payment.agentId, sideAgent, referral?.assignedAgent];
}

/** Resolve the agent shown for a deal without borrowing the opposite side's agent. */
export function getPaymentAgentId(payment: PaymentAgentSlots): string | null {
  for (const agentId of paymentAgentSlots(payment)) {
    if (agentId) return agentId.toString();
  }
  return null;
}

/** Prefer the deal's agent and side before falling back to intake, never the opposite side. */
export function getPaymentAgentDesignation(
  payment: PaymentAgentSlots,
  designationMap: Map<string, NetworkDesignation | null>
): NetworkDesignation | null {
  for (const agentId of paymentAgentSlots(payment)) {
    if (!agentId) continue;
    const designation = designationMap.get(agentId.toString());
    if (designation) return designation;
  }
  return payment.referral ? getIntakeDesignation(payment.referral) : null;
}
