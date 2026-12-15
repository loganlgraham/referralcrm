import { normalizeReferralStatus, type ReferralStatus } from '@/constants/referrals';

const stages = {
  'New Lead': 'Lead',
  Paired: 'Lead',
  'In Communication': 'Spoke with Customer',
  'Active Lead': 'Showing Homes',
  'Under Contract': 'Under Contract',
  Closed: 'Closed',
  Lost: 'Nurture',
  Terminated: 'Nurture',
} as const satisfies Record<ReferralStatus, string>;

export type FubBuyerStage = (typeof stages)[ReferralStatus] | 'Attempted Contact' | 'Trash';

export type BuyerProgress = {
  clientType?: string | null;
  dealSide?: string | null;
  status?: string | null;
  buyStatus?: string | null;
  buyLostReason?: string | null;
  lostReason?: string | null;
  buyContactAttempted?: boolean;
};

/** The saved purchase status already includes deal milestones and the buyer's answer after termination. */
export function fubBuyerStage(referral: BuyerProgress): FubBuyerStage | null {
  const buyerOnly = referral.clientType === 'Buyer' || (!referral.clientType && referral.dealSide === 'buy');
  if (!buyerOnly && referral.clientType !== 'Both') return null;
  const status = normalizeReferralStatus(referral.buyStatus ?? (buyerOnly ? referral.status : null));
  if (!status) return null;
  if (status === 'Paired' && referral.buyContactAttempted) return 'Attempted Contact';
  if (status === 'Lost') {
    // Explicit null means a new loss with no reported reason. Only legacy single-side buyers
    // may fall back to the overall reason. Never infer Trash from the sale.
    const reason = buyerOnly && referral.buyLostReason === undefined ? referral.lostReason : referral.buyLostReason;
    if (reason === 'duplicate_or_invalid') return 'Trash';
  }
  return stages[status];
}

const existingProgress = new Set([
  'Attempted Contact', 'Spoke with Customer', 'Appointment Set', 'Met with Customer',
  'Showing Homes', 'Submitting Offers', 'Under Contract', 'Closed',
]);

export function confirmsBuyerStage(target: FubBuyerStage, stage: string, changed: boolean) {
  return target === stage || (!changed && (target === 'Lead' || target === 'Attempted Contact') && existingProgress.has(stage));
}
