import type { McReportResult } from '@/lib/mc-referral-report';
import { deliverMcReport, mcReportRecipients } from '@/lib/server/mc-referral-reports';
import { McReferralSchedule, type McScheduleRecord } from '@/models/mc-referral-schedule';
import { computeNextRunAt } from '@/models/scheduled-report';

const CONCURRENCY = 3;
const MAX_WORK_MS = 85_000;
const LEASE_MS = 150_000;

async function runSchedule(schedule: McScheduleRecord, now: Date, deadline: number) {
  const { _id, mcIds, cadence, nextRunAt, includeMetrics, lockedUntil } = schedule;
  const lock = { _id, enabled: true, lockedUntil, nextRunAt };
  const total: McReportResult = { sent: 0, skipped: 0, failed: 0 };
  const pending = mcIds.filter(id => {
    const previous = schedule.deliveries?.[id];
    if (previous?.attemptedFor.getTime() !== nextRunAt.getTime()) return true;
    total[previous.outcome]++;
    return false;
  });
  const recipients = new Map((await mcReportRecipients(pending)).map(mc => [mc.id, mc]));

  async function processRecipient(id: string) {
    const mc = recipients.get(id);
    const path = `deliveries.${id}`;
    const lastSentAt = schedule.deliveries?.[id]?.lastSentAt ?? null;

    // Reserve before handing the message to the provider. If the process dies
    // after handoff, never replay that MC's message for this occurrence.
    async function reserve() {
      const result = await McReferralSchedule.updateOne(lock, {
        $set: { [path]: { attemptedFor: nextRunAt, outcome: 'failed', lastSentAt } }
      });
      return result.matchedCount === 1;
    }

    const outcome = mc
      ? await deliverMcReport(mc, { now, cadence, includeMetrics, lastSentAt }, reserve)
      : 'skipped';
    total[outcome]++;
    await McReferralSchedule.updateOne(lock, {
      $set: { [path]: { attemptedFor: nextRunAt, outcome, lastSentAt: outcome === 'sent' ? now : lastSentAt } }
    });
  }

  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    if (Date.now() >= deadline) {
      // A later invocation can finish a large list from the saved checkpoints.
      await McReferralSchedule.updateOne(lock, { $set: { lockedUntil: null } });
      return false;
    }
    if (i && !await McReferralSchedule.exists(lock)) return false;
    await Promise.all(pending.slice(i, i + CONCURRENCY).map(processRecipient));
  }
  await McReferralSchedule.updateOne(lock, {
    $set: { lastResult: total, lastRunAt: now, nextRunAt: computeNextRunAt(cadence, now), lockedUntil: null }
  });
  return true;
}

export async function runDueMcReports(now = new Date()) {
  const deadline = Date.now() + MAX_WORK_MS;
  let completed = 0;
  while (Date.now() < deadline) {
    const schedule = await McReferralSchedule.findOneAndUpdate({
      enabled: true, nextRunAt: { $lte: now },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }]
    }, { $set: { lockedUntil: new Date(Date.now() + LEASE_MS) } },
    { sort: { nextRunAt: 1 }, new: true }).lean();
    if (!schedule) break;
    if (await runSchedule(schedule, now, deadline)) completed++;
  }
  return { completed };
}
