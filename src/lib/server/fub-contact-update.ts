import { createHash } from 'node:crypto';

import { buildFubContactCustomFields, FUB_CONTACT_CUSTOM_FIELD_NAMES, type FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import { AFC_FUB_LENDER_ID, KRISTEN_FUB_BROKER_ID, LOGAN_FUB_BROKER_ID, shouldStartFubAudit, type MockFubNoteInput, type VerifiedAgentMapping } from '@/lib/fub/fub-send-policy';
import { extractFubMcTag } from '@/lib/fub/mc-tag';
import { MockFubOperationError, type MockFubApprovalResult, type MockFubClient } from '@/lib/fub/mock-fub-orchestrator';
import { fubReferralRoute, routingAgent, type FubReferralRoute } from '@/lib/referral-routing';
import { buildFubReengagementNote, buildMortgageConsultantNote, resolveMortgageConsultant } from '@/lib/server/fub-mortgage-consultants';
import { FubSendAttempt, MockFubSendAttempt, type FubContactUpdateState, type MockFubSendAttemptRecord } from '@/models/mock-fub';

export type SendReceipt = Pick<MockFubSendAttemptRecord, '_id' | 'status' | 'approvalKey' | 'personId' |
  'selectedAgentId' | 'selectedAgentName' | 'selectionSource' | 'fubUserId' | 'steps' | 'earlyRoute' |
  'route' | 'contactUpdate' | 'consultantId' | 'initiatedBy' | 'intakeFinishedAt' | 'completedAt'>;

type ContactPlan = {
  route: FubReferralRoute;
  intakeRoute?: 'AHA_OOS';
  mcTag?: string;
  personId: number;
  expectedOwnerId: number;
  fields: FubContactCustomFields;
  confirmedFields?: FubContactCustomFields;
  agentId?: string;
  consultantId?: string;
  transferToUserId?: number;
  note: MockFubNoteInput | null;
  audit: boolean;
};

type ContactPreview = {
  approvalKey: string;
  designation?: FubReferralRoute;
  attemptStatus: MockFubApprovalResult['status'];
  updates?: string[];
  waitingFor?: string[];
  review?: string;
};

export function handoffStage(referral: { clientType?: unknown; buyStatus?: unknown; status?: unknown }): string {
  return String(referral.clientType === 'Both' ? referral.buyStatus ?? referral.status : referral.status);
}

export function consultantNote(referralId: string, referral: Record<string, any>, reengagement: boolean) {
  const contact = resolveMortgageConsultant(referral.lender, referral.source);
  if (!contact?.name || !contact.email || !contact.phone) return null;
  const borrower = referral.borrower;
  const firstName = String(borrower?.firstName || '').trim() || String(borrower?.name || '').trim().split(/\s+/)[0];
  return reengagement
    ? buildFubReengagementNote(referralId, firstName, referral.lender, referral.source)
    : buildMortgageConsultantNote(referralId, referral.lender, referral.source);
}

export const OOS_TO_AHA_REVIEW = 'Manual review required. This referral started as OOS and now has an AHA agent. Check the owner, lead source and tags in FUB before any transfer.';

/** A receipt, never today's intake mailbox, determines the destination of an update. */
export async function planContactUpdate(
  receipt: SendReceipt,
  referralId: string,
  referral: Record<string, any>,
  linkedId: number | null | undefined,
  resolveAgent: (agentId: string) => Promise<VerifiedAgentMapping | null>,
): Promise<{ preview: ContactPreview; plan?: ContactPlan }> {
  const saved = receipt.contactUpdate;
  const preview: ContactPreview = {
    approvalKey: receipt.approvalKey,
    attemptStatus: saved?.status ?? 'success',
  };
  const hold = (review: string) => ({ preview: { ...preview, review } });
  const completed = (name: string) => receipt.steps?.find(step => step.name === name && step.status === 'succeeded')?.result;
  const assignment = completed('assign_agent');
  // Older sends can only be extended when their own receipts prove the route and owner.
  const tags = Array.isArray(assignment?.tags) ? assignment.tags : [];
  const originalRoute = receipt.route ?? receipt.earlyRoute ?? (tags.includes('AGIT') ? 'AGIT'
    : tags.includes('OOS Referral') ? 'AHA_OOS' : tags.includes('AFCLead') ? 'AHA' : undefined);
  if (!originalRoute || !assignment) return { preview };
  const assignedRoute = fubReferralRoute(referral);
  const earlyOos = receipt.earlyRoute === 'AHA_OOS' && originalRoute === 'AHA_OOS';
  // Only an early OOS push with no confirmed agent can change to AGIT.
  // Once confirmed the agent and designation must match the update receipt.
  const firstAgent = !saved?.agentId && !receipt.selectedAgentId;
  const route = saved?.agentRoute ?? (earlyOos && firstAgent && assignedRoute === 'AGIT' ? 'AGIT' : originalRoute);
  preview.designation = route;
  if (earlyOos && assignedRoute === 'AHA') return hold(OOS_TO_AHA_REVIEW);
  if (saved?.status === 'running') {
    if (Date.now() - new Date(saved.at).getTime() > 120_000) preview.attemptStatus = 'ambiguous';
    return { preview };
  }
  if (saved?.status === 'ambiguous') return { preview };
  if (saved?.review) return hold(saved.review);
  const personId = receipt.personId;
  if (!personId || personId !== linkedId || !Number.isSafeInteger(personId) || personId <= 0) {
    return hold('The linked customer changed. Review the FUB record before updating.');
  }
  const expectedOwnerId = saved?.transfer?.userId ?? assignment.assignedUserId;
  const preserved = assignment.assignmentPreserved === true;
  if (typeof expectedOwnerId !== 'number' || !Number.isSafeInteger(expectedOwnerId) || expectedOwnerId <= 0 ||
      (!preserved && assignment.assignedUserId !== receipt.fubUserId)) {
    return hold('Review the original FUB assignment before updating.');
  }
  if (earlyOos && (expectedOwnerId !== KRISTEN_FUB_BROKER_ID || preserved || route === 'AHA')) {
    return hold('Review the FUB owner before updating this OOS referral.');
  }
  const agent = routingAgent<Record<string, any>>(referral);
  const agentId = agent?._id?.toString();
  const consultantId = referral.lender?._id?.toString();
  const previousAgent = saved?.agentId ?? receipt.selectedAgentId?.toString();
  const previousConsultant = saved?.consultantId ?? receipt.consultantId;
  const label = (route === 'AHA_OOS' ? 'OOS' : route) + ' agent';
  if (agent && (assignedRoute !== route || (previousAgent && previousAgent !== agentId))) {
    return hold('The assigned agent differs from the original ' + label + ' selection. Review the FUB record.');
  }
  if (previousConsultant && consultantId && consultantId !== previousConsultant) {
    return hold('The mortgage consultant changed. Review the FUB record.');
  }
  const current = buildFubContactCustomFields({
    route,
    mortgageConsultant: resolveMortgageConsultant(referral.lender, referral.source),
    outOfStateAgent: agent,
  });
  const populated = completed('populate_fields');
  const mcTag = earlyOos && typeof populated?.mcTag === 'string' ? extractFubMcTag({ mc: populated.mcTag }) : null;
  const original = populated?.customFields as FubContactCustomFields | undefined;
  const confirmed = { ...original, ...saved?.fields };
  const fields: FubContactCustomFields = {};
  for (const key of FUB_CONTACT_CUSTOM_FIELD_NAMES) {
    if (!current[key]) continue;
    if (confirmed[key] && confirmed[key] !== current[key]) {
      return hold('Contact details differ from the last push. Review the FUB record before updating.');
    }
    if (!confirmed[key]) fields[key] = current[key];
  }
  const noteReceipt = completed('add_note');
  const noteSent = saved?.noteSent || (preserved ? !!noteReceipt : noteReceipt?.mortgageConsultantNoteComplete === true);
  const note = noteSent ? null : consultantNote(referralId, referral, preserved);
  let transferToUserId: number | undefined;
  if (receipt.earlyRoute === 'AHA' && agentId && !saved?.transfer && !preserved) {
    const resolved = completed('resolve_customer');
    if (resolved?.created !== true || resolved.personId !== personId || expectedOwnerId !== LOGAN_FUB_BROKER_ID) {
      return hold('This customer already existed. Review the FUB owner before assigning an agent.');
    }
    const mapping = await resolveAgent(agentId);
    if (mapping?.state !== 'ready' || mapping.fubUserId === AFC_FUB_LENDER_ID || mapping.fubUserId === LOGAN_FUB_BROKER_ID) {
      return hold('Review the assigned agent’s FUB account before transferring this customer.');
    }
    transferToUserId = mapping.fubUserId;
  }
  if (saved?.auditPending && !agentId) return hold('Review the AHA agent assignment before continuing.');
  const audit = !!saved?.auditPending || (!!transferToUserId && shouldStartFubAudit(route, handoffStage(referral)));
  const updates: string[] = [];
  const waitingFor: string[] = [];
  const updateAgent = (earlyOos && firstAgent && agentId) || transferToUserId || saved?.auditPending || Object.keys(fields).some(key => key.startsWith('customOOS'));
  const updateConsultant = note || Object.keys(fields).some(key => key.startsWith('customMC'));
  if (updateAgent) updates.push(label);
  if (updateConsultant) updates.push('mortgage consultant');
  const missingAgent = route === 'AHA'
    ? receipt.earlyRoute && !previousAgent && !preserved
    : FUB_CONTACT_CUSTOM_FIELD_NAMES.some(key => key.startsWith('customOOS') && !confirmed[key]);
  if (missingAgent && !updateAgent) waitingFor.push(label);
  if (!noteSent && !updateConsultant) waitingFor.push('mortgage consultant');
  preview.waitingFor = waitingFor;
  if (!updates.length) return { preview };
  // Check previously sent values in the same group to avoid mixing two people's information.
  const confirmedFields = Object.fromEntries(Object.entries(confirmed).filter(([key]) =>
    key.startsWith('customMC') ? updateConsultant : updateAgent));
  const plan = {
    route, personId, expectedOwnerId, fields, agentId, consultantId, transferToUserId, note, audit,
    ...(earlyOos ? { intakeRoute: 'AHA_OOS' as const } : {}),
    ...(mcTag ? { mcTag } : {}),
    ...(Object.keys(confirmedFields).length ? { confirmedFields } : {}),
  };
  preview.updates = updates;
  preview.approvalKey = createHash('sha256').update(JSON.stringify([referralId, receipt.approvalKey, saved?.revision, plan])).digest('hex');
  return { preview, plan };
}

/** Atomically claim a revision before touching FUB. Never replay an uncertain write. */
export async function applyContactUpdate(input: {
  live: boolean;
  receipt: SendReceipt;
  actorId: string;
  approvalKey: string;
  plan: ContactPlan;
  client: MockFubClient;
  linkMatches: () => Promise<boolean>;
}): Promise<MockFubApprovalResult> {
  const { receipt, actorId, approvalKey, plan, client } = input;
  const model = input.live ? FubSendAttempt : MockFubSendAttempt;
  const previous = receipt.contactUpdate;
  const state: FubContactUpdateState = {
    ...previous, revision: (previous?.revision ?? 0) + 1, status: 'running', at: new Date(), actorId,
  };
  const identity = { _id: receipt._id, personId: plan.personId, status: 'success' };
  const result = (status: MockFubApprovalResult['status']): MockFubApprovalResult => ({
    status, personId: plan.personId, steps: [], recovered: previous?.status === 'partial_failure' && status === 'success',
  });
  const claimed = await model.updateOne({
    ...identity, 'contactUpdate.revision': previous?.revision ?? { $exists: false },
    'contactUpdate.status': { $nin: ['running', 'ambiguous'] },
  }, { $set: { contactUpdate: state } });
  if (!claimed.modifiedCount) return result('running');
  const checkpoint = async () => {
    state.at = new Date();
    const saved = await model.updateOne({
      ...identity, 'contactUpdate.revision': state.revision, 'contactUpdate.status': 'running',
    }, { $set: { contactUpdate: state } });
    if (!saved.matchedCount) throw new Error('Contact update is no longer reserved.');
  };
  const checkLink = async () => {
    if (!await input.linkMatches()) throw new MockFubOperationError('definitive', 'link_changed', 'The linked FUB customer changed.', 409);
  };
  try {
    if (!client.updateContact) throw new Error('Contact updates are unavailable.');
    await checkLink();
    const beganAt = new Date();
    await client.updateContact({
      personId: plan.personId, expectedOwnerId: plan.expectedOwnerId, route: plan.route,
      customFields: plan.fields,
      ...(plan.intakeRoute ? { intakeRoute: plan.intakeRoute } : {}),
      ...(plan.mcTag ? { mcTag: plan.mcTag } : {}),
      ...(plan.confirmedFields ? { confirmedFields: plan.confirmedFields } : {}),
      ...(plan.transferToUserId ? { transferToUserId: plan.transferToUserId } : {}),
      operationKey: approvalKey + ':update_contact',
    });
    state.fields = { ...state.fields, ...plan.fields };
    if (plan.agentId) {
      state.agentId = plan.agentId;
      state.agentRoute = plan.route;
    }
    if (plan.consultantId) state.consultantId = plan.consultantId;
    if (plan.transferToUserId) {
      state.transfer = { userId: plan.transferToUserId, beganAt, at: new Date() };
      state.auditPending = plan.audit;
    }
    if (plan.note) {
      await checkpoint();
      await checkLink();
      await client.addNote({ personId: plan.personId, note: plan.note, operationKey: receipt.approvalKey + ':deferred_mc:add_note' });
      state.noteSent = true;
    }
    if (state.auditPending) {
      await checkpoint();
      await checkLink();
      if (!client.startAuditPlaybook) throw new Error('Missing playbook service.');
      await client.startAuditPlaybook({ personId: plan.personId, operationKey: receipt.approvalKey + ':transfer:start_automation' });
      state.auditPending = false;
    }
    state.status = 'success';
  } catch (error) {
    const definitive = error instanceof MockFubOperationError && error.certainty === 'definitive';
    state.status = definitive ? 'partial_failure' : 'ambiguous';
    if (definitive && error.status === 409) state.review = 'Review the FUB record. ' + error.message;
  }
  await checkpoint();
  return result(state.status);
}
