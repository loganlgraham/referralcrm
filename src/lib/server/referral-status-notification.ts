import type { Session } from 'next-auth';
import { createAdminNotifications } from '@/lib/server/notifications';
import type { ReferralSide } from '@/lib/server/referral-sides';
import type { ReferralDocument } from '@/models/referral';

export async function notifyAdminsOfReferralStatus(
  referral: Pick<ReferralDocument, '_id' | 'borrower' | 'status'>,
  actor: Session['user'],
  previousStatus: string | null,
  newContractSide?: ReferralSide
) {
  const statusChanged = previousStatus !== referral.status;
  const enteredUnderContract = statusChanged && referral.status === 'Under Contract';
  const agentOrMcStatusChange = statusChanged && (actor.role === 'agent' || actor.role === 'mc');
  if (!enteredUnderContract && !agentOrMcStatusChange && !newContractSide) return;

  const actorName = actor.name || actor.email || 'A team member';
  const borrowerName = referral.borrower?.name || 'a referral';
  const action = newContractSide && !enteredUnderContract
    ? `marked a ${newContractSide}-side deal Under Contract`
    : `changed status from ${previousStatus ?? 'Unknown'} to ${referral.status}`;

  await createAdminNotifications({
    type: 'status_change',
    referralId: referral._id,
    borrowerName,
    actorRole: actor.role,
    actorName,
    content: `${actorName} ${action} for ${borrowerName}`,
  });
}
