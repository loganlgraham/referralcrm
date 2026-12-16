import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NextRequest, NextResponse } from 'next/server';

import { adminMcReport, previewOptions, unavailableMc } from '@/lib/server/mc-referral-report-request';
import { mcReportRecipients, prepareMcReport } from '@/lib/server/mc-referral-reports';
import { McReferralSchedule } from '@/models/mc-referral-schedule';

export const maxDuration = 60;

export function POST(request: NextRequest) {
  return adminMcReport(async () => {
    const options = previewOptions.parse(await request.json().catch(() => null));
    // The sandboxed preview cannot rely on cookies to load protected assets.
    // Embed both PNGs here only. Delivered emails use the public brand URLs.
    const [[mc], schedule, icon, wordmark] = await Promise.all([
      mcReportRecipients([options.mcId]),
      options.scheduleId ? McReferralSchedule.findById(options.scheduleId).lean() : null,
      readFile(join(process.cwd(), 'public/brand/email-icon.png'), 'base64'),
      readFile(join(process.cwd(), 'public/brand/email-wordmark.png'), 'base64')
    ]);
    if (!mc) return unavailableMc();
    const { email, empty } = await prepareMcReport(mc, {
      ...options, now: new Date(), lastSentAt: schedule?.deliveries?.[mc.id]?.lastSentAt
    }, {
      icon: `data:image/png;base64,${icon}`,
      wordmark: `data:image/png;base64,${wordmark}`
    });
    return NextResponse.json({ subject: email.subject, html: email.html, empty });
  });
}
