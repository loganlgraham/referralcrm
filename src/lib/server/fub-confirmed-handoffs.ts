import { LOGAN_FUB_BROKER_ID } from '@/lib/fub/fub-send-policy';
import type { FubReferralRoute } from '@/lib/referral-routing';
import { FubSendAttempt, type FubContactUpdateState } from '@/models/mock-fub';

type Step = { name: string; status: string; startedAt?: Date; completedAt?: Date; result?: Record<string, unknown> };
type Attempt = {
  personId: number;
  fubUserId: number;
  steps: Step[];
  earlyRoute?: FubReferralRoute;
  contactUpdate?: Pick<FubContactUpdateState, 'transfer'>;
};
export type ConfirmedHandoff = { personId: number; agentId: number; at: string; beganAt: string };

export function confirmedHandoff(row: Attempt): ConfirmedHandoff | null {
  const assignment = row.steps.find(step => step.name === 'assign_agent' && step.status === 'succeeded');
  const result = assignment?.result;
  if (result?.assignmentPreserved === true) return null;
  if (!assignment?.completedAt || !result || result.assignedUserId !== row.fubUserId ||
      !Number.isSafeInteger(row.personId) || row.personId <= 0 || !Number.isSafeInteger(row.fubUserId) || row.fubUserId <= 0) return null;
  const creation = row.steps.find(step => step.name === 'resolve_customer' && step.status === 'succeeded' &&
    step.result?.created === true && step.result.personId === row.personId);
  if (row.earlyRoute === 'AHA') {
    // The broker is a temporary owner. Start the call clock only on a confirmed agent transfer.
    const transfer = row.contactUpdate?.transfer;
    if (!creation || row.fubUserId !== LOGAN_FUB_BROKER_ID || !transfer ||
        !Number.isSafeInteger(transfer.userId) || transfer.userId <= 0 || transfer.userId === row.fubUserId ||
        !(transfer.beganAt instanceof Date) || !(transfer.at instanceof Date) ||
        !(assignment.completedAt <= transfer.beganAt && transfer.beganAt <= transfer.at)) return null;
    return { personId: row.personId, agentId: transfer.userId, at: transfer.at.toISOString(), beganAt: transfer.beganAt.toISOString() };
  }
  if (!creation && (result.previousUserId === undefined || result.previousUserId === row.fubUserId)) return null;
  const began = creation?.startedAt ?? assignment.startedAt ?? assignment.completedAt;
  return { personId: row.personId, agentId: row.fubUserId, at: assignment.completedAt.toISOString(), beganAt: began.toISOString() };
}

export async function readConfirmedHandoffs(days: number, readAt: string): Promise<ConfirmedHandoff[]> {
  const end = new Date(readAt);
  const start = new Date(end.getTime() - days * 86_400_000);
  const window = { $gte: start, $lte: end };
  const attempts = await FubSendAttempt.find({
    fixtureRunId: 'aha-production',
    $or: [
      {
        earlyRoute: { $ne: 'AHA' },
        steps: { $elemMatch: { name: 'assign_agent', status: 'succeeded', completedAt: window } },
      },
      { earlyRoute: 'AHA', 'contactUpdate.transfer.at': window },
    ],
  }).select('personId fubUserId earlyRoute contactUpdate.transfer steps.name steps.status steps.result.created steps.result.personId steps.result.assignedUserId steps.result.previousUserId steps.result.assignmentPreserved steps.startedAt steps.completedAt')
    .limit(2001).lean<Attempt[]>();
  if (attempts.length > 2000) throw new Error('Assignment window exceeds the report limit.');
  return attempts.flatMap(attempt => {
    const handoff = confirmedHandoff(attempt);
    return handoff ? [handoff] : [];
  });
}
