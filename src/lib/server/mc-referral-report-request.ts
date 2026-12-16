import type { Session } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdmin } from '@/lib/auth';
import type { McReportSchedule } from '@/lib/mc-referral-report';
import { connectMongo } from '@/lib/mongoose';
import type { McScheduleRecord } from '@/models/mc-referral-schedule';
import { reportScheduleSchema } from '@/lib/server/dashboard-report-request';

export const reportId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid record ID.').toLowerCase();
export const deliveryOptions = z.object({
  mcIds: z.array(reportId).min(1, 'Select at least one MC.').transform(ids => [...new Set(ids)]),
  includeMetrics: z.boolean()
}).strict();
export const scheduleOptions = reportScheduleSchema.extend(deliveryOptions.shape).strict();
export const previewOptions = z.object({
  mcId: reportId,
  includeMetrics: z.boolean(),
  cadence: z.enum(['one-time', 'daily', 'weekly', 'monthly']),
  scheduleId: reportId.optional()
}).strict();

export function scheduleSummary(record: McScheduleRecord): McReportSchedule {
  return {
    id: String(record._id),
    name: record.name,
    mcIds: record.mcIds,
    cadence: record.cadence,
    includeMetrics: record.includeMetrics,
    enabled: record.enabled,
    nextRunAt: record.nextRunAt.toISOString(),
    lastRunAt: record.lastRunAt?.toISOString() ?? null,
    lastResult: record.lastResult ?? null
  };
}

export const unavailableMc = () => new NextResponse(
  'Choose active MCs with valid email addresses. Refresh the list and try again.', { status: 400 }
);

export async function adminMcReport(action: (session: Session) => Promise<NextResponse>) {
  try {
    const session = await requireAdmin();
    await connectMongo();
    const response = await action(session);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) return new NextResponse(error.issues[0].message, { status: 400 });
    const status = (error as { status?: number })?.status;
    if (status === 401 || status === 403) return new NextResponse('Admin access required.', { status });
    console.error('[MC referral updates] Request failed', error instanceof Error ? error.name : 'Unknown error');
    return new NextResponse('Unable to process the MC referral update. Please try again.', { status: 500 });
  }
}
