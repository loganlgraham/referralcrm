import { Schema, model, models, type Model, type Types } from 'mongoose';

import { routingFactSchema, type RoutingFact } from '@/lib/routing-preview/types';

export type ReviewedRoutingFact = {
  data: RoutingFact;
  reviewedBy: Types.ObjectId;
  reviewedAt: Date;
  reviewedVersion: number;
};

export type RoutingCoverage = {
  zipCoverage: string[];
  coverageLocations: { label: string; zipCodes: string[] }[];
};

export type RoutingProfile = {
  _id: Types.ObjectId;
  version: number;
  bio: string;
  facts: ReviewedRoutingFact[];
  addedCoverage?: RoutingCoverage;
};

const reviewedFact = new Schema<ReviewedRoutingFact>({
  data: {
    type: Schema.Types.Mixed,
    required: true,
    validate: (value: unknown) => routingFactSchema.safeParse(value).success,
  },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reviewedAt: { type: Date, required: true },
  reviewedVersion: { type: Number, required: true, min: 1 },
}, { _id: false, strict: 'throw' });

const addedCoverage = new Schema<RoutingCoverage>({
  zipCoverage: [String],
  coverageLocations: [new Schema({ label: String, zipCodes: [String] }, { _id: false })],
}, { _id: false });

// Only the resulting areas are public. The review history and coverage ownership stay private.
const profileSchema = new Schema<RoutingProfile>({
  _id: { type: Schema.Types.ObjectId, ref: 'Agent', required: true },
  version: { type: Number, required: true, min: 1 },
  bio: { type: String, default: '', maxlength: 4000 },
  facts: { type: [reviewedFact], default: [] },
  addedCoverage: { type: addedCoverage, required: false },
}, { timestamps: true, versionKey: false, strict: 'throw' });

export const AgentRoutingProfile: Model<RoutingProfile> =
  models.AgentRoutingProfile || model<RoutingProfile>('AgentRoutingProfile', profileSchema);
