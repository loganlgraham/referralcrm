import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';

import { connectMongo } from '@/lib/mongoose';
import { requireAdmin } from '@/lib/auth';
import { ScheduledReport, computeNextRunAt } from '@/models/scheduled-report';

import { dashboardReportConfigSchema } from '@/lib/dashboard-report-config';
import { reportDeliverySchema, reportScheduleSchema } from '@/lib/server/dashboard-report-request';

export async function PATCH(request: NextRequest, context: { params: { id: string } }): Promise<NextResponse> {
  const { id } = context.params;
  if (!Types.ObjectId.isValid(id)) {
    return new NextResponse('Invalid schedule id', { status: 400 });
  }

  await connectMongo();
  try {
    await requireAdmin();
  } catch (err) {
    const { status = 401, message = 'Unauthorized' } = err as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return new NextResponse('Enter a valid report configuration.', { status: 400 });
  }
  const existing = await ScheduledReport.findById(id).lean();
  if (!existing) return new NextResponse('Schedule not found', { status: 404 });
  const proposed = { ...existing, ...payload };
  const config = dashboardReportConfigSchema.safeParse(proposed);
  const delivery = reportDeliverySchema.safeParse(proposed);
  const scheduling = reportScheduleSchema.safeParse(proposed);
  if (!config.success) return new NextResponse(config.error.issues[0].message, { status: 400 });
  if (!delivery.success) return new NextResponse(delivery.error.issues[0].message, { status: 400 });
  if (!scheduling.success) return new NextResponse(scheduling.error.issues[0].message, { status: 400 });
  const { cadence, enabled, name } = scheduling.data;
  const update: Record<string, unknown> = {
    ...config.data,
    // Mongoose drops undefined update values; explicitly clear obsolete dates.
    customStartDate: config.data.customStartDate ?? null,
    customEndDate: config.data.customEndDate ?? null,
    ...delivery.data,
    name: name || `${config.data.reportName} (${cadence})`,
    cadence,
    enabled
  };
  if (cadence !== existing.cadence || (enabled && existing.nextRunAt <= new Date())) {
    update.nextRunAt = computeNextRunAt(cadence);
  }

  const updated = await ScheduledReport.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
  if (!updated) {
    return new NextResponse('Schedule not found', { status: 404 });
  }

  return NextResponse.json({ success: true, id: updated._id.toString() });
}

export async function DELETE(_request: NextRequest, context: { params: { id: string } }): Promise<NextResponse> {
  const { id } = context.params;
  if (!Types.ObjectId.isValid(id)) {
    return new NextResponse('Invalid schedule id', { status: 400 });
  }

  await connectMongo();
  try {
    await requireAdmin();
  } catch (err) {
    const { status = 401, message = 'Unauthorized' } = err as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }

  const deleted = await ScheduledReport.findByIdAndDelete(id);
  if (!deleted) {
    return new NextResponse('Schedule not found', { status: 404 });
  }
  return NextResponse.json({ success: true });
}
