import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import type { Types } from 'mongoose';

import { fubBuyerStage, type BuyerProgress } from '@/lib/fub/buyer-stage';
import { VERIFIED_FUB_ACCOUNT_ID, VERIFIED_FUB_ORGANIZATION } from '@/lib/intelligence/access-control';
import { dropIntelligenceCacheForParticipant } from '@/lib/intelligence/remote';
import { liveFubEnabled, updateFubBuyerStage } from '@/lib/server/live-fub-handoff';
import { IntelligenceLink } from '@/models/intelligence-link';
import { Referral } from '@/models/referral';

const borrower = {
  organization: VERIFIED_FUB_ORGANIZATION,
  fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
  participantKey: 'borrower',
};
const noTimestamps = { timestamps: false };
const leaseMs = 90_000; // Longer than the handoff's 45-second timeout.
const retryMs = 5 * 60_000;
const progressFields = 'clientType dealSide status buyStatus buyLostReason lostReason buyContactAttempted';

type Claim = {
  _id: Types.ObjectId;
  referralId: Types.ObjectId;
  fubPersonId: number;
  stageSyncVersion: string;
  stageSyncAttempts: number;
};

function logFailure(referralId: string, error: unknown) {
  console.warn('Follow Up Boss buyer stage sync failed', {
    referralId, error: error instanceof Error ? error.name : 'unknown',
  });
}

// A duplicated referral can point at the very same FUB person as the real purchase.
async function wouldDisplaceAnotherBuyer(job: Claim, target: 'Nurture' | 'Trash') {
  const others = await IntelligenceLink.distinct('referralId', {
    ...borrower, fubPersonId: job.fubPersonId, referralId: { $ne: job.referralId },
  });
  if (!others.length) return false;
  const purchases = await Referral.find({ _id: { $in: others }, deletedAt: null })
    .select(progressFields).lean<BuyerProgress[]>();
  return purchases.some(purchase => {
    const stage = fubBuyerStage(purchase);
    return stage && stage !== 'Trash' && (target === 'Trash' || stage !== 'Nurture');
  });
}

/** Only mark an existing borrower link. Neither the destination nor the stage comes from the browser. */
export async function queueFubBuyerStage(referralId: string, expectedPersonId?: number): Promise<boolean> {
  if (process.env.VERCEL_ENV !== 'production' || process.env.REFERRIO_FUB_ACCOUNT_ID !== VERIFIED_FUB_ACCOUNT_ID) return false;
  if (expectedPersonId !== undefined && (!Number.isSafeInteger(expectedPersonId) || expectedPersonId <= 0)) return false;
  try {
    const queued = await IntelligenceLink.updateOne(
      { ...borrower, referralId, fubPersonId: expectedPersonId ?? { $gt: 0 } },
      { $set: { stageSyncVersion: randomUUID(), stageSyncDueAt: new Date(), stageSyncAttempts: 0 } },
      noTimestamps,
    );
    if (queued.matchedCount && liveFubEnabled()) {
      waitUntil(deliverBuyerStage(referralId).catch(error => logFailure(referralId, error)));
    }
    return queued.matchedCount > 0;
  } catch (error) {
    // A confirmed CRM save must not turn into a failed request or a duplicate deal.
    logFailure(referralId, error);
    return false;
  }
}

/** One worker per borrower link. Coalesce overlapping saves and always reread the purchase on retry. */
async function deliverBuyerStage(referralId: string): Promise<'sent' | 'skipped' | 'retry'> {
  const now = new Date();
  const stageSyncLeaseUntil = new Date(now.getTime() + leaseMs);
  const job = await IntelligenceLink.findOneAndUpdate({
    ...borrower, referralId, fubPersonId: { $gt: 0 }, stageSyncDueAt: { $lte: now },
    $or: [{ stageSyncLeaseUntil: null }, { stageSyncLeaseUntil: { $lte: now } }],
  }, {
    $set: { stageSyncLeaseUntil }, $inc: { stageSyncAttempts: 1 },
  }, { ...noTimestamps, new: true }).select('referralId fubPersonId stageSyncVersion stageSyncAttempts').lean<Claim | null>();
  if (!job) return 'skipped';

  const lease = { ...borrower, _id: job._id, fubPersonId: job.fubPersonId, stageSyncLeaseUntil };
  const version = { ...lease, stageSyncVersion: job.stageSyncVersion };
  let outcome: 'sent' | 'skipped' | 'retry' = 'skipped';
  let confirmed: { stage: string; at: Date } | undefined;
  let shared = false;
  try {
    const referral = await Referral.findOne({ _id: job.referralId, deletedAt: null })
      .select(progressFields).lean<BuyerProgress | null>();
    const stage = referral && fubBuyerStage(referral);
    shared = (stage === 'Nurture' || stage === 'Trash') && await wouldDisplaceAnotherBuyer(job, stage);
    if (stage && !shared && Number.isSafeInteger(job.fubPersonId) && await IntelligenceLink.exists(version)) {
      const receipt = await updateFubBuyerStage(job.fubPersonId, stage);
      confirmed = { stage: receipt.stage, at: new Date() };
      dropIntelligenceCacheForParticipant(borrower.organization, borrower.fubAccountId, referralId, borrower.participantKey);
      outcome = 'sent';
    }
  } catch (error) {
    logFailure(referralId, error);
    outcome = 'retry';
  }

  const nextDelay = Math.min(2 ** (job.stageSyncAttempts - 1), 72) * retryMs;
  const finished = await IntelligenceLink.updateOne(version, outcome === 'retry' ? {
    $set: { stageSyncDueAt: new Date(Date.now() + nextDelay) },
    $unset: { stageSyncLeaseUntil: 1 },
  } : {
    $set: { stageSyncSharedContact: shared, ...(confirmed ? { stageSyncConfirmed: confirmed } : {}) },
    $unset: {
      stageSyncDueAt: 1, stageSyncVersion: 1, stageSyncLeaseUntil: 1, stageSyncAttempts: 1,
      ...(!confirmed ? { stageSyncConfirmed: 1 } : {}),
    },
  }, noTimestamps);
  if (!finished.matchedCount) {
    // A newer save arrived while the request was in flight. Never acknowledge it with the old receipt.
    const released = await IntelligenceLink.updateOne(lease, { $unset: { stageSyncLeaseUntil: 1 } }, noTimestamps);
    if (released.matchedCount) return deliverBuyerStage(referralId);
  }
  return outcome;
}

export async function retryFubBuyerStages() {
  const counts = { sent: 0, skipped: 0, retry: 0 };
  if (!liveFubEnabled()) return counts;
  const deadline = Date.now() + 60_000;
  const jobs = await IntelligenceLink.find({ ...borrower, fubPersonId: { $gt: 0 }, stageSyncDueAt: { $lte: new Date() } })
    .sort({ stageSyncDueAt: 1 }).limit(20).select('referralId').lean<Array<{ referralId: Types.ObjectId }>>();
  for (const job of jobs) {
    if (Date.now() >= deadline) break;
    counts[await deliverBuyerStage(String(job.referralId))]++;
  }
  return counts;
}
