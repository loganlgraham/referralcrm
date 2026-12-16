import { NextRequest, NextResponse } from 'next/server';

import { isTransactionalEmailConfigured } from '@/lib/email';
import { adminMcReport, deliveryOptions, unavailableMc } from '@/lib/server/mc-referral-report-request';
import { deliverMcReport, mcReportRecipients } from '@/lib/server/mc-referral-reports';

export const maxDuration = 120;

export function POST(request: NextRequest) {
  return adminMcReport(async () => {
    const { mcIds, includeMetrics } = deliveryOptions.parse(await request.json().catch(() => null));
    if (!isTransactionalEmailConfigured()) return new NextResponse('Email is not configured.', { status: 503 });
    const recipients = await mcReportRecipients(mcIds);
    if (recipients.length !== mcIds.length) return unavailableMc();
    const result = { sent: 0, skipped: 0, failed: 0 };
    const now = new Date();
    for (let i = 0; i < recipients.length; i += 3) {
      const batch = recipients.slice(i, i + 3);
      const outcomes = await Promise.all(batch.map(mc => deliverMcReport(mc, { now, includeMetrics, cadence: 'one-time' })));
      for (const outcome of outcomes) result[outcome]++;
    }
    return NextResponse.json(result);
  });
}
