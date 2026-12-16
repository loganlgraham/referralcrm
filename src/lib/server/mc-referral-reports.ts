import { isDeepStrictEqual } from 'node:util';
import { subDays, subMonths } from 'date-fns';
import { utcToZonedTime, zonedTimeToUtc } from 'date-fns-tz';
import { z } from 'zod';

import { REPORT_TIME_ZONE } from '@/lib/dashboard-report-config';
import { sendTransactionalEmail } from '@/lib/email';
import type { McReportEmailInput, McReportRecipient, McReportResult } from '@/lib/mc-referral-report';
import { loadMcReferralReportData } from '@/lib/server/mc-referral-report-data';
import { buildMcReferralReportEmail } from '@/lib/server/mc-referral-report-email';
import { LenderMC } from '@/models/lender';

const emailAddress = z.string().trim().email();
export async function mcReportRecipients(ids?: string[]): Promise<McReportRecipient[]> {
  const rows = await LenderMC.find({ active: { $ne: false }, ...(ids ? { _id: { $in: ids } } : {}) })
    .select('_id name email').sort({ name: 1, _id: 1 })
    .lean<{ _id: unknown; name: string; email: string }[]>();
  return rows.flatMap(row => {
    const email = emailAddress.safeParse(row.email);
    return email.success ? [{ id: String(row._id), name: row.name, email: email.data }] : [];
  });
}

type Options = Pick<McReportEmailInput, 'cadence' | 'now'> & {
  includeMetrics: boolean;
  lastSentAt?: Date | null;
};

// Every MC has an independent history. A preview, failed send or a different
// schedule must never move the cutoff for the next personalized message.
export function mcReportSince({ now, cadence, lastSentAt }: Options) {
  if (lastSentAt && lastSentAt < now) return lastSentAt;
  const local = utcToZonedTime(now, REPORT_TIME_ZONE);
  const previous = cadence === 'monthly' ? subMonths(local, 1) : subDays(local, cadence === 'daily' ? 1 : 7);
  return zonedTimeToUtc(previous, REPORT_TIME_ZONE);
}

export async function prepareMcReport(
  mc: McReportRecipient,
  options: Options,
  previewBrand?: { icon: string; wordmark: string }
) {
  const { now, cadence, includeMetrics } = options;
  const query = { mcId: mc.id, now, since: mcReportSince(options), includeMetrics, previousMonth: cadence === 'monthly' };
  const data = await loadMcReferralReportData(query);
  const empty = !data.referrals.length && !Object.values(data.metrics ?? {}).some(count => count > 0);
  const email = await buildMcReferralReportEmail({ ...data, now, since: query.since, cadence, mcName: mc.name }, previewBrand);
  return { query, data, empty, email };
}

export async function deliverMcReport(
  mc: McReportRecipient,
  options: Options,
  beforeSend?: () => Promise<boolean>
): Promise<keyof McReportResult> {
  try {
    const report = await prepareMcReport(mc, options);
    if (report.empty) return 'skipped';

    // Summarization may take several seconds. Do not send a stale draft when a
    // note was hidden, a borrower moved, or the lender changed in that interval.
    const [[current], latest] = await Promise.all([
      mcReportRecipients([mc.id]),
      loadMcReferralReportData(report.query)
    ]);
    if (!isDeepStrictEqual(current, mc) || !isDeepStrictEqual(latest, report.data)) return 'skipped';
    if (beforeSend && !(await beforeSend())) return 'skipped';
    const sent = await sendTransactionalEmail({ ...report.email, to: [mc.email], context: { lenderId: mc.id } });
    return sent ? 'sent' : 'failed';
  } catch (error) {
    console.error('[MC referral updates] Delivery failed', mc.id, error instanceof Error ? error.name : 'Unknown error');
    return 'failed';
  }
}
