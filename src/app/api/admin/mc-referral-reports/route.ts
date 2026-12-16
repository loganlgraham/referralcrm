import { NextRequest, NextResponse } from 'next/server';

import {
  adminMcReport, scheduleOptions, scheduleSummary, unavailableMc
} from '@/lib/server/mc-referral-report-request';
import { mcReportRecipients } from '@/lib/server/mc-referral-reports';
import { McReferralSchedule } from '@/models/mc-referral-schedule';
import { computeNextRunAt } from '@/models/scheduled-report';

export const dynamic = 'force-dynamic';

export function GET() {
  return adminMcReport(async () => {
    const [mcs, records] = await Promise.all([
      mcReportRecipients(),
      McReferralSchedule.find({}).sort({ createdAt: -1 }).lean()
    ]);
    return NextResponse.json({ mcs, schedules: records.map(scheduleSummary) });
  });
}

export function POST(request: NextRequest) {
  return adminMcReport(async session => {
    const config = scheduleOptions.parse(await request.json().catch(() => null));
    const recipients = await mcReportRecipients(config.mcIds);
    if (recipients.length !== config.mcIds.length) return unavailableMc();
    const record = await McReferralSchedule.create({
      ...config,
      name: config.name || 'MC referral updates',
      createdBy: session.user.id,
      nextRunAt: computeNextRunAt(config.cadence)
    });
    return NextResponse.json({ schedule: scheduleSummary(record) });
  });
}
