import { NextRequest, NextResponse } from 'next/server';

import { adminMcReport, previewOptions, unavailableMc } from '@/lib/server/mc-referral-report-request';
import { mcReportRecipients, prepareMcReport } from '@/lib/server/mc-referral-reports';
import { McReferralSchedule } from '@/models/mc-referral-schedule';

export const maxDuration = 60;

export function POST(request: NextRequest) {
  return adminMcReport(async () => {
    const options = previewOptions.parse(await request.json().catch(() => null));
    const [[mc], schedule] = await Promise.all([
      mcReportRecipients([options.mcId]),
      options.scheduleId ? McReferralSchedule.findById(options.scheduleId).lean() : null
    ]);
    if (!mc) return unavailableMc();
    const { email, empty } = await prepareMcReport(mc, {
      ...options, now: new Date(), lastSentAt: schedule?.deliveries?.[mc.id]?.lastSentAt
    });
    // Load the same brand files from this deployment inside the Settings frame.
    const html = email.html.replaceAll('src="https://referrio.app/brand/', 'src="/brand/');
    return NextResponse.json({ subject: email.subject, html, empty });
  });
}
