import { Types } from 'mongoose';

import { operationalClosingDay } from '@/lib/closing-day';
import { propertyZip } from '@/lib/routing-preview/deal-identity';
import type { RecordedClosing } from '@/lib/routing-preview/geography';
import { resolvePaymentAgentIdForMetrics } from '@/lib/server/agent-metrics';
import { Payment } from '@/models/payment';

type RecordedDeal = {
  referralId: Types.ObjectId;
  side?: 'buy' | 'sell';
  agentId?: Types.ObjectId;
  propertyCity?: string;
  propertyPostalCode?: string;
  propertyAddress?: string;
  closingDate: Date;
  contractPriceCents?: number;
  referral: {
    clientType?: string;
    assignedAgent?: Types.ObjectId;
    buySideAgent?: Types.ObjectId;
    sellSideAgent?: Types.ObjectId;
    closedPriceCents?: number;
  };
};

/** One read across candidates. Only the actual property is evidence of a closing.
 * Keep the current referral marked so an overlapping upload cannot score it either. */
export async function recordedClosings(
  agentIds: string[],
  range: { from: string; through: string },
  currentReferralId?: string,
) {
  const byAgent = new Map<string, RecordedClosing[]>();
  if (!agentIds.length) return byAgent;
  const requested = new Set(agentIds);
  const recorded = await Payment.aggregate<RecordedDeal>([
    { $match: {
      status: { $in: ['closed', 'payment_sent', 'paid'] },
      agentId: { $in: [...agentIds.map(id => new Types.ObjectId(id)), null] },
      agentAttribution: { $ne: 'OUTSIDE_AGENT' },
      usedAssignedAgent: { $ne: false },
      // Include the next UTC morning, then enforce the exact Mountain calendar days below.
      closingDate: { $gte: new Date(range.from), $lt: new Date(Date.parse(range.through) + 2 * 86_400_000) },
    } },
    { $lookup: { from: 'referrals', localField: 'referralId', foreignField: '_id', as: 'referral' } },
    { $unwind: '$referral' },
    { $match: { 'referral.deletedAt': null } },
    { $project: {
      referralId: 1, side: 1, agentId: 1, propertyPostalCode: 1, propertyAddress: 1, propertyCity: 1,
      closingDate: 1, contractPriceCents: 1, 'referral.clientType': 1, 'referral.assignedAgent': 1,
      'referral.buySideAgent': 1, 'referral.sellSideAgent': 1, 'referral.closedPriceCents': 1,
    } },
  ]);
  for (const row of recorded) {
    const side = row.side ?? (row.referral.clientType === 'Buyer' ? 'buy' : row.referral.clientType === 'Seller' ? 'sell' : null);
    if (side !== 'buy' && side !== 'sell') continue;
    const agentId = resolvePaymentAgentIdForMetrics({ ...row, side });
    if (!agentId || !requested.has(agentId)) continue;
    const date = operationalClosingDay(row.closingDate);
    if (!date || date < range.from || date > range.through) continue;
    const cents = row.contractPriceCents || (row.referral.clientType !== 'Both' && row.referral.closedPriceCents);
    const address = row.propertyAddress?.trim();
    const deals = byAgent.get(agentId) ?? [];
    deals.push({
      side, date, address, city: row.propertyCity?.trim() ?? '',
      zip: propertyZip(row.propertyPostalCode, address),
      price: cents && cents > 0 ? cents / 100 : null,
      currentReferral: String(row.referralId) === currentReferralId,
    });
    byAgent.set(agentId, deals);
  }
  return byAgent;
}
