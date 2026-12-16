import { Schema, model, models, type Model, type Types } from 'mongoose';

import type { McReportResult, McReportSchedule } from '@/lib/mc-referral-report';

export type McDelivery = {
  attemptedFor: Date;
  outcome: keyof McReportResult;
  lastSentAt: Date | null;
};

// This report has a different recipient and permissions model from a shared admin report.
// Store MC ids and delivery checkpoints only. Never persist report contents or addresses.
export type McScheduleRecord = Omit<McReportSchedule, 'id' | 'lastRunAt' | 'nextRunAt'> & {
  _id: Types.ObjectId;
  createdBy: string;
  lastRunAt: Date | null;
  nextRunAt: Date;
  lockedUntil: Date | null;
  deliveries: Record<string, McDelivery>;
};

const delivery = new Schema<McDelivery>({
  attemptedFor: { type: Date, required: true },
  outcome: { type: String, enum: ['sent', 'skipped', 'failed'], required: true },
  lastSentAt: { type: Date, default: null }
}, { _id: false });

const schema = new Schema<McScheduleRecord>({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  mcIds: { type: [String], required: true },
  cadence: { type: String, enum: ['daily', 'weekly', 'monthly'], required: true },
  enabled: { type: Boolean, default: true },
  includeMetrics: { type: Boolean, required: true },
  createdBy: { type: String, required: true },
  lastRunAt: { type: Date, default: null },
  nextRunAt: { type: Date, required: true },
  lockedUntil: { type: Date, default: null },
  deliveries: { type: Map, of: delivery, default: () => ({}) },
  lastResult: {
    type: new Schema<McReportResult>({ sent: Number, skipped: Number, failed: Number }, { _id: false }),
    default: null
  }
}, { timestamps: true });

schema.index({ enabled: 1, nextRunAt: 1 });

export const McReferralSchedule: Model<McScheduleRecord> =
  models.McReferralSchedule || model<McScheduleRecord>('McReferralSchedule', schema);
