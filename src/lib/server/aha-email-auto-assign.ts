import { waitUntil } from '@vercel/functions';
import { Types } from 'mongoose';

import { resolveVerifiedAgentMapping, type AgentFubMapping } from '@/lib/fub/fub-send-policy';
import { compareRecommendations, type AgentRecommendation } from '@/lib/recommendations/agent-policy';
import { logReferralActivity } from '@/lib/server/activities';
import { dueTimeDenver } from '@/lib/server/admin-task-reconciler';
import { buildAgentRecommendations } from '@/lib/server/agent-recommendations';
import { readAhaAutoAssignOwner } from '@/lib/server/aha-auto-assign-settings';
import { liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { readAhaAgentMappings, sendAutoAssignedAha } from '@/lib/server/mock-fub-send';
import { createAdminNotifications } from '@/lib/server/notifications';
import { AdminTask } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { Referral, type ReferralDocument } from '@/models/referral';

type Assignment = { paired: boolean; message: string };
type Handoff = Parameters<typeof sendAutoAssignedAha>[0] & { borrowerName: string; agentName: string };

function manual(reason: string): Assignment {
  return { paired: false, message: `Assign manually. ${reason}` };
}

function bestLinkedAgent(recommendations: AgentRecommendation[], links: AgentFubMapping[]) {
  const eligible = recommendations.filter(agent => agent.adequateHistory).sort(compareRecommendations);
  for (const agent of eligible) {
    const mapping = resolveVerifiedAgentMapping(links, agent.agentId);
    if (mapping.state === 'ready') return { agent, fubUserId: mapping.fubUserId };
  }
  return null;
}

function reportError(referralId: string, action: string, error: unknown) {
  console.error('[AHA auto-assignment]', { referralId, action, error: error instanceof Error ? error.name : 'unknown' });
}

/** Called only for the winner of the inbound message insert, never from a referral edit or replay. */
export async function autoAssignAhaEmail(
  referral: ReferralDocument & { updatedAt?: Date },
  duplicateLoanNumber: boolean,
): Promise<Assignment | null> {
  const email = referral.inboundEmail;
  if (process.env.VERCEL_ENV !== 'production' || email?.channel !== 'AHA' || !email.messageId ||
      referral.org !== 'AHA' || referral.ahaBucket !== 'AHA' || referral.origin !== 'admin') return null;

  const referralId = String(referral._id);
  try {
    const ownerId = await readAhaAutoAssignOwner(email.receivedAt);
    if (!ownerId) return null;
    if (!liveFubEnabled()) return manual('Follow Up Boss is unavailable.');
    if (duplicateLoanNumber) return manual('Another referral uses this loan number.');
    const { name, email: address, phone } = referral.borrower;
    if (!name?.trim() || (!phone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
      return manual('Check the client name and contact information.');
    }

    const [ranking, links] = await Promise.all([
      buildAgentRecommendations({ referral, mcOverride: undefined, zipOverride: null, fubPermitted: false, autoAssignAha: true }),
      readAhaAgentMappings(),
    ]);
    if (ranking.state !== 'ready' || ranking.provisional) {
      return manual('No eligible AHA agent has enough referral history.');
    }
    const match = bestLinkedAgent(ranking.recommendations, links);
    if (!match) {
      return manual('No eligible AHA agent has a verified Follow Up Boss account.');
    }

    const { agent, fubUserId } = match;
    const agentId = new Types.ObjectId(agent.agentId);
    const [stillEligible, currentOwner] = await Promise.all([
      Agent.exists({ _id: agentId, ahaDesignation: 'AHA', active: { $ne: false } }),
      readAhaAutoAssignOwner(email.receivedAt),
    ]);
    if (currentOwner !== ownerId) return null;
    if (!stillEligible) return manual('The recommended agent is no longer available.');

    const now = new Date();
    const side = referral.clientType === 'Seller' ? 'sell' : 'buy';
    const agentField = `${side}SideAgent`;
    const audit = { actorRole: 'system', timestamp: now };
    // A staff edit while the rankings were loading wins. Only the successful write starts a handoff.
    const paired = await Referral.updateOne({
      _id: referral._id, updatedAt: referral.updatedAt, deletedAt: null, origin: 'admin',
      org: 'AHA', ahaBucket: 'AHA', 'inboundEmail.channel': 'AHA', 'inboundEmail.messageId': email.messageId,
      clientType: referral.clientType, status: 'New Lead', buyStatus: 'New Lead', sellStatus: 'New Lead',
      assignedAgent: null, buySideAgent: null, sellSideAgent: null, agentSelectionSource: null,
    }, {
      $set: {
        assignedAgent: agentId, [agentField]: agentId, dealSide: side, agentSelectionSource: 'auto',
        status: 'Paired', [`${side}Status`]: 'Paired', statusLastUpdated: now,
        'sla.lastPairedAt': now, 'sla.timeToAssignmentHours': 0,
        agentSuggestion: {
          status: 'applied', agentId, agentName: agent.name, policyVersion: ranking.policyVersion,
          // Agents and MCs can read this snapshot. Keep performance metrics in the staff-only panel.
          reasons: [], provisional: false, updatedAt: now,
        },
      },
      $push: { audit: { $each: [
        { ...audit, field: agentField, previousValue: null, newValue: agent.agentId },
        { ...audit, field: 'status', previousValue: 'New Lead', newValue: 'Paired' },
      ] } },
    });
    if (paired.modifiedCount !== 1) return null;

    // The signed webhook can finish without waiting for the FUB notes and automation.
    const delivery = finishHandoff({
      referralId, ownerId, messageId: email.messageId, agentId: agent.agentId,
      fubUserId, agentName: agent.name, borrowerName: name,
    }).catch(error => reportError(referralId, 'record handoff', error));
    try {
      waitUntil(delivery);
    } catch {
      // The pairing is already saved. Finish the same send if background scheduling failed.
      await delivery;
    }
    return { paired: true, message: `Automatically paired with ${agent.name}. Sending to Follow Up Boss.` };
  } catch (error) {
    reportError(referralId, 'pair', error);
    return manual('Automatic assignment could not be confirmed.');
  }
}

async function finishHandoff(input: Handoff) {
  const { referralId, agentName, borrowerName } = input;
  const task = { referralId, ruleKey: 'aha_auto_assign_fub_review', cycleKey: 'once' };
  const pendingId = new Types.ObjectId();
  // Keep a fallback if the worker stops mid-send. Only an untouched placeholder
  // from this run can be removed. Counting it as dismissed would skew task KPIs.
  await AdminTask.updateOne(task, { $setOnInsert: {
    _id: pendingId,
    title: 'Check the automatic assignment in Follow Up Boss',
    description: `Check whether ${agentName} received this lead before retrying the send.`,
    priority: 'urgent', category: 'assignment', status: 'open', createdBy: 'system', dueAt: dueTimeDenver(new Date()),
    snoozedUntil: new Date(Date.now() + 5 * 60_000),
  } }, { upsert: true }).catch(error => reportError(referralId, 'create review task', error));

  const handoff = await sendAutoAssignedAha(input).catch(error => {
    reportError(referralId, 'send', error);
    return null;
  });
  const result = handoff?.ok ? handoff.result : null;
  const assignment = result?.steps.find(step => step.name === 'assign_agent' && step.status === 'succeeded')?.result;
  const preserved = assignment?.assignmentPreserved === true;
  const awaitingMc = result?.steps.some(step => step.result?.reason === 'awaiting_mc');
  const confirmed = result?.status === 'success' && assignment?.assignedUserId === input.fubUserId && !awaitingMc;

  const message = confirmed
    ? `Follow Up Boss confirmed the assignment to ${agentName}.`
    : preserved
      ? `Follow Up Boss kept the existing agent. Review the pairing with ${agentName}.${awaitingMc ? ' Add mortgage consultant details to send the reengagement note.' : ''}`
      : 'The automatic send to Follow Up Boss could not be confirmed. Check the handoff on the referral before retrying.';

  await Promise.all([
    logReferralActivity({ referralId, actorRole: 'system', channel: 'update', content: message }),
    confirmed
      ? AdminTask.deleteOne({ ...task, _id: pendingId, status: 'open', createdBy: 'system', updatedBy: null })
      : createAdminNotifications({
          type: 'status_change', referralId, borrowerName, actorRole: 'System',
          actorName: 'AHA auto-assignment', content: `${borrowerName} was paired with ${agentName}. ${message}`,
        }),
  ]);
}
