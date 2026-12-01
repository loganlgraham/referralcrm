import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { requireAdmin } from '@/lib/auth';
import { ScheduledReport, computeNextRunAt } from '@/models/scheduled-report';
import { dashboardReportConfigSchema } from '@/lib/dashboard-report-config';
import { reportDeliverySchema, reportScheduleSchema } from '@/lib/server/dashboard-report-request';

export async function GET(): Promise<NextResponse> {
  await connectMongo();
  try {
    await requireAdmin();
  } catch (err) {
    const { status = 401, message = 'Unauthorized' } = err as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }

  const schedules = await ScheduledReport.find({})
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({
    schedules: schedules.map((schedule) => ({
      id: schedule._id.toString(),
      name: schedule.name,
      reportName: schedule.reportName,
      reportTimeframe: schedule.reportTimeframe,
      customStartDate: schedule.customStartDate ?? null,
      customEndDate: schedule.customEndDate ?? null,
      metricSettings: schedule.metricSettings ?? {},
      upcomingClosingDays: schedule.upcomingClosingDays ?? 7,
      metrics: schedule.metrics,
      network: schedule.network,
      recipients: schedule.recipients,
      cadence: schedule.cadence,
      attachCsv: schedule.attachCsv,
      enabled: schedule.enabled,
      lastRunAt: schedule.lastRunAt ? schedule.lastRunAt.toISOString() : null,
      nextRunAt: schedule.nextRunAt.toISOString(),
      createdAt: schedule.createdAt?.toISOString?.() ?? null
    }))
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const payload: unknown = await request.json().catch(() => null);

  await connectMongo();
  let session;
  try {
    session = await requireAdmin();
  } catch (err) {
    const { status = 401, message = 'Unauthorized' } = err as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }

  const config = dashboardReportConfigSchema.safeParse(payload);
  const delivery = reportDeliverySchema.safeParse(payload);
  const scheduling = reportScheduleSchema.safeParse(payload);
  if (!config.success) return new NextResponse(config.error.issues[0].message, { status: 400 });
  if (!delivery.success) return new NextResponse(delivery.error.issues[0].message, { status: 400 });
  if (!scheduling.success) return new NextResponse(scheduling.error.issues[0].message, { status: 400 });
  const { cadence, enabled } = scheduling.data;
  const created = await ScheduledReport.create({
    ...config.data,
    ...delivery.data,
    name: scheduling.data.name || `${config.data.reportName} (${cadence})`,
    cadence,
    enabled,
    nextRunAt: computeNextRunAt(cadence),
    createdBy: session.user?.id ?? session.user?.email ?? null
  });

  return NextResponse.json({
    schedule: {
      id: created._id.toString(),
      name: created.name,
      cadence: created.cadence,
      nextRunAt: created.nextRunAt.toISOString(),
      enabled: created.enabled
    }
  });
}
