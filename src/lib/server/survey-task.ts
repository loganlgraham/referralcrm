import type { TaskRuleDefinition } from '@/lib/server/admin-task-rules';
import { AdminTask } from '@/models/admin-task';

// Created by the actual closing event, independently of the under-contract schedule.
export const SEND_SURVEYS_RULE: TaskRuleDefinition = {
  ruleKey: 'send_surveys',
  title: 'Send surveys',
  category: 'communication',
  dueOffsetDays: 0,
  statuses: ['Closed'],
  cycleType: 'once',
};

/** Only resolve the task for the selected deal. A lost referral has no deal task. */
export async function resolveSurveyTask({
  referralId, dealId, actorId, action,
}: {
  referralId: string;
  dealId: string;
  actorId: string;
  action: 'sent' | 'skipped' | 'restored';
}) {
  if (!/^[a-f\d]{24}$/i.test(dealId)) return;
  const filter = { referralId, paymentId: dealId, ruleKey: SEND_SURVEYS_RULE.ruleKey };
  const now = new Date();
  try {
    if (action === 'restored') {
      await AdminTask.updateOne(
        { ...filter, status: 'dismissed', closingAutoDismissed: true },
        {
          $set: { status: 'open', updatedBy: actorId },
          $unset: { closingAutoDismissed: '', dismissedAt: '', dismissedBy: '' },
        },
      );
      return;
    }
    const resolution = action === 'sent'
      ? { status: 'completed', completedAt: now, completedBy: actorId }
      : { status: 'dismissed', dismissedAt: now, dismissedBy: actorId, closingAutoDismissed: true };
    await AdminTask.updateOne(
      { ...filter, status: 'open' },
      { $set: { ...resolution, updatedBy: actorId } },
    );
  } catch (error) {
    // The invitation or skip already succeeded. Do not prompt an admin to send it again.
    console.error('[Admin Tasks] Failed to update Send surveys task:', { referralId, dealId, action, error });
  }
}
