import { NextRequest, NextResponse } from 'next/server';

import {
  adminMcReport, reportId, scheduleOptions, scheduleSummary, unavailableMc
} from '@/lib/server/mc-referral-report-request';
import { mcReportRecipients } from '@/lib/server/mc-referral-reports';
import { McReferralSchedule } from '@/models/mc-referral-schedule';
import { computeNextRunAt } from '@/models/scheduled-report';

type Context = { params: { id: string } };
const notFound = () => new NextResponse('Schedule not found.', { status: 404 });

export function PATCH(request: NextRequest, { params }: Context) {
  return adminMcReport(async () => {
    const id = reportId.parse(params.id);
    const changes = scheduleOptions.partial().parse(await request.json().catch(() => null));
    if (!Object.keys(changes).length) return new NextResponse('Choose a change.', { status: 400 });
    const current = await McReferralSchedule.findById(id).lean();
    if (!current) return notFound();
    const { mcIds, cadence, enabled, name, includeMetrics } = { ...current, ...changes };
    if (changes.mcIds || enabled) {
      const recipients = await mcReportRecipients(mcIds);
      if (recipients.length !== mcIds.length) return unavailableMc();
    }
    const now = new Date();
    const resumingOverdue = !current.enabled && enabled && current.nextRunAt <= now;
    const nextRunAt = cadence !== current.cadence || resumingOverdue
      ? computeNextRunAt(cadence, now) : current.nextRunAt;
    const removed = current.mcIds.filter(mcId => !mcIds.includes(mcId));
    // A pause can interrupt a running batch. Other edits must not release its
    // lease or erase the next occurrence if the job finished during editing.
    const updated = await McReferralSchedule.findOneAndUpdate({
      _id: id, nextRunAt: current.nextRunAt, enabled: current.enabled,
      ...(enabled ? { $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] } : {})
    }, {
      $set: { name: name || 'MC referral updates', mcIds, includeMetrics, cadence, enabled, nextRunAt, lockedUntil: null },
      ...(removed.length ? { $unset: Object.fromEntries(removed.map(mcId => [`deliveries.${mcId}`, 1])) } : {})
    }, { new: true, runValidators: true }).lean();
    if (!updated) return new NextResponse('Delivery is underway or this schedule changed. Refresh and try again.', { status: 409 });
    return NextResponse.json({ schedule: scheduleSummary(updated) });
  });
}

export function DELETE(_request: NextRequest, { params }: Context) {
  return adminMcReport(async () => {
    const deleted = await McReferralSchedule.findByIdAndDelete(reportId.parse(params.id));
    return deleted ? NextResponse.json({ success: true }) : notFound();
  });
}
