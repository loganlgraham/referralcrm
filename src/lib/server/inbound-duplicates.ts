import { Types } from 'mongoose';

import { sendTransactionalEmail } from '@/lib/email';
import { renderDuplicateMcEmail, renderReassignmentAdminEmail } from '@/lib/email-templates/inbound-duplicate';
import { buildReferralLink } from '@/lib/referral-links';
import { logReferralActivity } from '@/lib/server/activities';
import { generateAndReconcileAdminTasks } from '@/lib/server/admin-task-reconciler';
import { buildReassignmentLink } from '@/lib/server/duplicate-reassignment-link';
import { acquireInboundLock } from '@/lib/server/inbound-lock';
import { createDuplicateNotifications } from '@/lib/server/notifications';
import { getAgentIdForSide } from '@/lib/server/referral-sides';
import { Agent } from '@/models/agent';
import { InboundDuplicateReview, type DuplicateReview, type InboundDraft } from '@/models/inbound-duplicate-review';
import { LenderMC } from '@/models/lender';
import { Notification } from '@/models/notification';
import { Referral, type ReferralDocument } from '@/models/referral';
import { User } from '@/models/user';
import { displayLoanFileNumber } from '@/utils/loan-file-number';

type Match = Pick<ReferralDocument,
  '_id' | 'borrower' | 'loanFileNumber' | 'lender' | 'assignedAgent' | 'buySideAgent' |
  'sellSideAgent' | 'inboundEmail' | 'clientType'>;
type Consultant = { _id: Types.ObjectId; name: string; email: string };
type AgentDetails = { name: string; phone?: string; email?: string; brokerage?: string };

const projection = 'borrower.name loanFileNumber lender assignedAgent buySideAgent sellSideAgent inboundEmail clientType';
const emailPattern = (value: string) =>
  new RegExp('^\\s*' + value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i');

function agentFor(match: Match, draft: InboundDraft) {
  // On a two-sided referral, assignedAgent can point to the opposite side.
  // Only legacy records with no side assignments can use the general fallback.
  if (match.clientType === 'Both' && (match.buySideAgent || match.sellSideAgent)) {
    const agent = draft.clientType === 'Seller' ? match.sellSideAgent : match.buySideAgent;
    return agent?.toString() ?? null;
  }
  const selling = match.clientType === 'Seller' || (match.clientType === 'Both' && draft.clientType === 'Seller');
  return getAgentIdForSide(match, selling ? 'sell' : 'buy');
}

async function matchBorrower(draft: InboundDraft): Promise<Match | null> {
  const matches = await Referral.find({
    deletedAt: null,
    'borrower.email': emailPattern(draft.borrower.email),
  }).select(projection).sort({ createdAt: -1, _id: -1 }).lean<Match[]>();
  // Historical duplicates exist. Prefer an exact file, then the latest pairing.
  return matches.find(m => draft.loanFileNumber && m.loanFileNumber === draft.loanFileNumber)
    ?? matches.find(m => agentFor(m, draft)) ?? matches[0] ?? null;
}

async function findConsultant(draft: InboundDraft, match: Match, source: string) {
  // Only send to an active directory entry. A forwarded From address or an
  // ambiguous source must never become an arbitrary recipient of borrower data.
  const lookup = (filter: object) => LenderMC.findOne({ ...filter, active: { $ne: false } })
    .select('name email').lean<Consultant | null>();
  if (draft.lender) return lookup({ _id: draft.lender });
  const from = draft.inboundEmail.from?.trim();
  if (from) {
    const sender = await lookup({ email: emailPattern(from.match(/<([^>]+)>/)?.[1] ?? from) });
    if (sender) return sender;
  }
  if (match.lender && /^(mc|mortgage consultant|lender)?$/i.test(source.trim())) {
    return lookup({ _id: match.lender });
  }
  return null;
}

function loanInUse(error: unknown) {
  const mongo = error as { code?: number; keyPattern?: { loanFileNumber?: number } };
  return mongo.code === 11000 && Boolean(mongo.keyPattern?.loanFileNumber);
}

function systemNote(content: string) {
  return {
    authorRole: 'system', authorName: 'Inbound Email Import', content,
    hiddenFromAgent: true, hiddenFromMc: true, emailedTargets: [], createdAt: new Date(),
  };
}

async function updateFileNumber(review: DuplicateReview, match: Match) {
  const { draft, previousLoanNumber } = review;
  const number = draft.loanFileNumber;
  if (!number || number === match.loanFileNumber) return;
  // Don't let a delayed delivery or interrupted retry undo a later file change.
  const receivedAt = draft.inboundEmail.receivedAt;
  if ((match.inboundEmail?.receivedAt && match.inboundEmail.receivedAt > receivedAt) ||
      await InboundDuplicateReview.exists({
        existingReferralId: match._id,
        'draft.inboundEmail.receivedAt': { $gt: receivedAt },
        'draft.loanFileNumber': { $gt: '' },
      })) return;
  const old = displayLoanFileNumber(previousLoanNumber);
  const note = systemNote(old
    ? `Loan file number updated from ${old} to ${number} after a duplicate referral email.`
    : `Loan file number ${number} added from a duplicate referral email. No previous number was on file.`);
  try {
    // One conditional write makes the history inseparable from the number.
    // Do not use the note endpoint, which also sends email and bell alerts.
    const result = await Referral.updateOne(
      { _id: match._id, deletedAt: null, loanFileNumber: previousLoanNumber ?? null },
      { $set: { loanFileNumber: number }, $push: { notes: note } },
    );
    review.loanConflict = result.matchedCount === 0;
  } catch (error) {
    if (!loanInUse(error)) throw error;
    review.loanConflict = true;
  }
}

async function queueDuplicate(
  draft: InboundDraft, source: string, match: Match, saved: DuplicateReview | null,
) {
  const agentId = agentFor(match, draft);
  const [agent, mc] = await Promise.all([
    agentId ? Agent.findById(agentId).select('name email phone brokerage').lean<AgentDetails | null>() : null,
    findConsultant(draft, match, source),
  ]);
  const review = saved ?? await InboundDuplicateReview.create({
    _id: draft._id,
    existingReferralId: match._id,
    draft: { ...draft, lender: mc?._id ?? draft.lender },
    borrowerName: match.borrower.name || draft.borrower.name || draft.borrower.email,
    mcName: mc?.name, agentName: agent?.name, previousLoanNumber: match.loanFileNumber,
  });

  await updateFileNumber(review, match);
  const details = [
    `Duplicate referral for ${draft.borrower.email}.`,
    draft.borrower.name && draft.borrower.name !== review.borrowerName
      ? `The email lists ${draft.borrower.name}.` : '',
    mc?.email ? `MC on file is ${mc.name}.` : 'No matching MC email. Please follow up manually.',
    agent ? `Paired with ${agent.name}.` : 'No agent on file.',
    draft.loanFileNumber ? `Incoming loan file ${draft.loanFileNumber}.` : '',
    review.loanConflict ? 'The loan number could not be updated. Please verify it.' : '',
  ];
  await createDuplicateNotifications({
    type: 'duplicate_referral', duplicateReviewId: review._id, referralId: match._id,
    actorRole: 'system', actorName: 'Inbound Email Import', borrowerName: review.borrowerName,
    content: details.filter(Boolean).join(' '),
  });

  if (mc?.email) {
    const sent = await sendTransactionalEmail({
      to: [mc.email],
      ...renderDuplicateMcEmail({
        borrowerName: review.borrowerName, mcName: mc.name, agent,
        reassignmentLink: buildReassignmentLink(String(review._id)),
      }),
      context: { referralId: String(match._id), lenderId: String(mc._id) },
    });
    if (!sent) throw new Error('Could not send the duplicate referral notice.');
  }
  await InboundDuplicateReview.updateOne({ _id: review._id }, {
    $set: { processedAt: new Date(), loanConflict: review.loanConflict },
  });
}

// Keep the same number on the original when a separate transfer is approved.
// The unique loan index prevents two live files from claiming the same number.
async function createAcceptedReferral(draft: InboundDraft) {
  try {
    await Referral.create(draft);
  } catch (error) {
    if (!loanInUse(error)) throw error;
    const note = systemNote(
      `Loan file number ${draft.loanFileNumber} is already on another referral. Verify the number for this transfer.`,
    );
    await Referral.create({ ...draft, loanFileNumber: undefined, notes: [...draft.notes, note] });
  }
}

// Called with the borrower lock held through the normal referral insert.
export async function checkInboundDuplicate(draft: InboundDraft, source: string) {
  // Check the reservation again inside the lock. A concurrent delivery can
  // finish during attachment processing, and a retry must not become a review.
  const [saved, inserted] = await Promise.all([
    InboundDuplicateReview.findById(draft._id).lean(),
    Referral.findOne({ _id: draft._id }).select('_id'),
  ]);
  if (saved?.processedAt || saved?.requestedAt || inserted) return 'duplicate';
  if (!saved && !draft.borrower.email.includes('@')) return null;
  const match = saved
    ? await Referral.findOne({ _id: saved.existingReferralId, deletedAt: null }).select(projection).lean<Match | null>()
    : await matchBorrower(draft);
  if (!match) return saved ? 'duplicate' : null;
  await queueDuplicate(saved?.draft ?? draft, source, match, saved);
  return 'pending_review';
}

async function withReview<T>(id: string, work: (review: DuplicateReview) => Promise<T>): Promise<T | null> {
  const key = await InboundDuplicateReview.findById(id).select('draft.borrower.email').lean();
  if (!key) return null;
  const release = await acquireInboundLock(key.draft.borrower.email);
  try {
    const review = await InboundDuplicateReview.findById(id).lean();
    return review ? await work(review) : null;
  } finally {
    await release();
  }
}

async function closeReviewAlerts(duplicateReviewId: Types.ObjectId) {
  await Notification.updateMany(
    { type: 'duplicate_referral', duplicateReviewId, readAt: null },
    { $set: { readAt: new Date() } },
  );
}

export async function decideInboundDuplicate(id: string, decision: 'accept' | 'reject', adminId: string) {
  return withReview(id, async review => {
    if (review.status !== 'pending' || review.requestedAt) return { status: 'conflict' as const };
    // The reserved _id also recovers an interrupted acceptance without creating
    // a second transfer. Once inserted, a later rejection cannot undo that insert.
    const inserted = await Referral.exists({ _id: review._id });
    const accepted = Boolean(inserted) || decision === 'accept';
    if (accepted && !inserted) await createAcceptedReferral(review.draft);
    const status = accepted ? 'accepted' as const : 'rejected' as const;
    const decisionResult = await InboundDuplicateReview.updateOne({ _id: review._id, status: 'pending' }, {
      $set: { status, decidedBy: new Types.ObjectId(adminId), decidedAt: new Date() },
    });
    if (!decisionResult.matchedCount) return { status: 'conflict' as const };
    const referralId = String(accepted ? review._id : review.existingReferralId);
    const completed = await Promise.allSettled([
      closeReviewAlerts(review._id),
      logReferralActivity({
        referralId, actorRole: 'admin', actorId: adminId, channel: 'update',
        content: accepted ? 'Accepted a duplicate email as a separate referral.' : 'Rejected a duplicate referral email.',
      }),
      ...(accepted ? [generateAndReconcileAdminTasks({ referralId, trigger: 'referral.created' })] : []),
    ]);
    if (completed.some(item => item.status === 'rejected')) {
      console.error('Could not finish all follow-up actions for a duplicate review.', { reviewId: id });
    }
    return { status, referralId };
  });
}

export async function requestAgentChange(id: string): Promise<'requested' | 'already_requested' | 'unavailable'> {
  const result = await withReview(id, async review => {
    if (review.adminEmailedAt) return 'already_requested' as const;
    const referralId = review.existingReferralId;
    const match = await Referral.findOne({ _id: referralId, deletedAt: null }).select(projection).lean<Match | null>();
    if (!match) return 'unavailable' as const;
    // An MC can still flag a borrower after an admin has dismissed the duplicate.
    // Preserve any completed decision. A pending item is no longer actionable.
    if (!review.requestedAt) {
      await InboundDuplicateReview.updateOne({ _id: review._id }, {
        $set: {
          requestedAt: new Date(),
          ...(review.status === 'pending' ? { status: 'reassignment_requested' } : {}),
        },
      });
    }
    const mcName = review.mcName || 'The mortgage consultant';
    const borrowerName = match.borrower.name || review.borrowerName;
    const agentId = agentFor(match, review.draft);
    const [agent, admins] = await Promise.all([
      agentId ? Agent.findById(agentId).select('name').lean<AgentDetails | null>() : null,
      User.find({ role: 'admin' }).select('email').lean<{ email?: string }[]>(),
      createDuplicateNotifications({
        type: 'agent_reassignment_requested', duplicateReviewId: review._id, referralId,
        borrowerName, actorRole: 'mc', actorName: mcName,
        content: `${mcName} reported that the borrower wants ${agentId ? 'a different agent' : 'an agent'}. Review the existing referral.`,
      }),
      closeReviewAlerts(review._id),
    ]);
    const addresses = admins.map(admin => admin.email?.trim().toLowerCase() || '').filter(Boolean);
    const sent = await sendTransactionalEmail({
      to: [...new Set(addresses)],
      ...renderReassignmentAdminEmail({
        borrowerName, mcName, agentName: agent?.name ?? '', referralLink: buildReferralLink(String(referralId)),
      }),
      context: { referralId: String(referralId) },
    });
    if (!sent) throw new Error('Could not send the agent change request.');
    await InboundDuplicateReview.updateOne({ _id: review._id }, { $set: { adminEmailedAt: new Date() } });
    return 'requested' as const;
  });
  return result ?? 'unavailable';
}
