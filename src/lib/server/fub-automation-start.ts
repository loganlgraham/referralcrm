import { FUB_NEW_LEAD_AUDIT_PLAYBOOK, type AutomationList, type FubAuditPlaybookResult, type FubEnrollment } from '@/lib/fub/automations';
import { MockFubOperationError } from '@/lib/fub/mock-fub-orchestrator';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { logReferralActivity } from '@/lib/server/activities';
import { readFubAutomations, startFubAutomation } from '@/lib/server/live-fub-handoff';
import { FubAutomationStart } from '@/models/fub-automation-start';

const positiveId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const unconfirmedStart = () => new MockFubOperationError(
  'ambiguous',
  'fub_automation_start_unconfirmed',
  'FUB did not confirm the start. Check the customer in Follow Up Boss before trying again.',
  502,
);

/** Shared by manual starts and handoffs, including contacts linked to multiple referrals. */
export async function startReservedFubAutomation(input: {
  accountId: string;
  personId: number;
  automationId: number;
  previousId: number;
  referralId: string;
  actorId: string;
  activityRole?: 'system' | 'admin';
}): Promise<{ personId: number; enrollment: FubEnrollment; auditIncomplete: boolean }> {
  const key = [input.accountId, input.personId, input.automationId, input.previousId].join(':');
  try {
    await FubAutomationStart.create({ _id: key, referralId: input.referralId, actorId: input.actorId });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw new MockFubOperationError(
        'ambiguous',
        'fub_automation_start_reserved',
        'A start was already requested. Check the customer in Follow Up Boss.',
        409,
      );
    }
    throw error;
  }

  let result: { personId: number; enrollment: FubEnrollment };
  try {
    result = await startFubAutomation(input.personId, input.automationId, input.previousId);
  } catch (error) {
    if (error instanceof MockFubOperationError && error.certainty === 'definitive') {
      await FubAutomationStart.deleteOne({ _id: key });
      throw error;
    }
    throw unconfirmedStart();
  }
  // Invalid or mismatched replies are uncertain outcomes, never permission to restart.
  if (result?.personId !== input.personId || result.enrollment?.automationId !== input.automationId
    || !positiveId(result.enrollment.id)) {
    throw unconfirmedStart();
  }

  const audit = await Promise.allSettled([
    FubAutomationStart.updateOne({ _id: key }, { $set: { enrollmentId: result.enrollment.id } }),
    logReferralActivity({
      referralId: input.referralId,
      actorRole: input.activityRole ?? 'admin',
      actorId: input.activityRole === 'system' ? undefined : input.actorId,
      channel: 'update',
      content: 'Started FUB automation “' + result.enrollment.name + '”.',
    }),
  ]);
  const auditIncomplete = audit.some(entry => entry.status === 'rejected');
  if (auditIncomplete) console.error('FUB automation start confirmed with incomplete local audit', {
    referralId: input.referralId, enrollmentId: result.enrollment.id,
  });
  return { ...result, auditIncomplete };
}

function unavailablePlaybook(message: string) {
  return new MockFubOperationError('definitive', 'fub_audit_playbook_unavailable', message, 503);
}

export async function ensureFubAuditPlaybook(input: {
  personId: number;
  referralId: string;
  actorId: string;
  activityRole?: 'system' | 'admin';
}): Promise<FubAuditPlaybookResult> {
  let list: AutomationList;
  try {
    list = await readFubAutomations(input.personId, true);
  } catch {
    throw unavailablePlaybook('Could not verify the new lead audit playbook in Follow Up Boss. Retry the handoff after automation access is available.');
  }
  if (list?.personId !== input.personId || !Array.isArray(list.enrollments) || !Array.isArray(list.choices)) {
    throw unavailablePlaybook('Follow Up Boss did not return a verified automation list for this customer. Retry the handoff.');
  }

  const enrollments = list.enrollments.filter(entry => entry?.name === FUB_NEW_LEAD_AUDIT_PLAYBOOK);
  const choices = list.choices.filter(entry => entry?.name === FUB_NEW_LEAD_AUDIT_PLAYBOOK);
  const automationIds = new Set([...enrollments.map(entry => entry.automationId), ...choices.map(entry => entry.id)]);
  if (automationIds.size === 0) {
    throw unavailablePlaybook('The “' + FUB_NEW_LEAD_AUDIT_PLAYBOOK + '” automation is unavailable in Follow Up Boss. Check its name and availability, then retry the handoff.');
  }
  if (automationIds.size !== 1 || !positiveId([...automationIds][0])) {
    throw unavailablePlaybook('More than one automation matches the new lead audit playbook, or its identity is invalid. Check the Follow Up Boss automation names before retrying.');
  }

  // The history can retain an older name after a definition is renamed. Once
  // the exact current title identifies the automation, its ID governs history.
  const automationId = [...automationIds][0];
  const matchingHistory = list.enrollments.filter(entry => entry?.automationId === automationId);
  if (matchingHistory.length) {
    if (matchingHistory.some(entry => !positiveId(entry.id))) {
      throw unavailablePlaybook('Follow Up Boss did not confirm the existing audit playbook enrollment. Check the customer before retrying.');
    }
    // Completed, paused, stopped, and active enrollments all prevent an automatic restart.
    const existing = matchingHistory.reduce((latest, entry) => entry.id > latest.id ? entry : latest);
    return {
      automationId: existing.automationId,
      enrollmentId: existing.id,
      name: existing.name,
      status: existing.status,
      alreadyStarted: true,
    };
  }

  if (choices.length !== 1 || !Number.isSafeInteger(choices[0].previousId) || choices[0].previousId < 0) {
    throw unavailablePlaybook('Follow Up Boss did not return one valid start option for the new lead audit playbook. Refresh its automation settings before retrying.');
  }
  const choice = choices[0];
  const result = await startReservedFubAutomation({
    ...input,
    accountId: VERIFIED_FUB_ACCOUNT_ID,
    automationId: choice.id,
    previousId: choice.previousId,
  });
  return {
    automationId: result.enrollment.automationId,
    enrollmentId: result.enrollment.id,
    name: result.enrollment.name,
    status: result.enrollment.status,
    alreadyStarted: false,
  };
}
