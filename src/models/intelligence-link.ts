import { Schema, model, models, Types } from 'mongoose';

const auditFields = {
  at: { type: Date, required: true },
  action: { type: String, enum: ['link', 'correct', 'unlink'], required: true },
  previousPersonId: { type: Number, default: null },
  nextPersonId: { type: Number, default: null },
};

const agentAuditSchema = new Schema(
  { ...auditFields, actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true } },
  { _id: false },
);

const customerAuditSchema = new Schema(
  {
    ...auditFields,
    initiatedBy: { type: String, enum: ['admin', 'inbound_email'] },
    actorId: {
      type: Schema.Types.ObjectId, ref: 'User',
      required(this: { initiatedBy?: string; action?: string }): boolean {
        return this.initiatedBy !== 'inbound_email' || this.action !== 'link';
      },
    },
  },
  { _id: false },
);

const intelligenceLinkSchema = new Schema(
  {
    stageSyncVersion: String,
    stageSyncDueAt: Date,
    stageSyncLeaseUntil: Date,
    stageSyncAttempts: Number,
    stageSyncSharedContact: Boolean,
    stageSyncConfirmed: { stage: String, at: Date },
    organization: { type: String, enum: ['AHA', 'AFC'], required: true },
    fubAccountId: { type: String, required: true },
    referralId: { type: Schema.Types.ObjectId, ref: 'Referral', required: true },
    participantKey: { type: String, required: true },
    fubPersonId: { type: Number, default: null },
    audit: { type: [customerAuditSchema], default: [] },
  },
  { timestamps: true },
);

intelligenceLinkSchema.index({ stageSyncDueAt: 1 }, { sparse: true });
intelligenceLinkSchema.index({ organization: 1, fubAccountId: 1, participantKey: 1, fubPersonId: 1 });
intelligenceLinkSchema.index(
  { organization: 1, fubAccountId: 1, referralId: 1, participantKey: 1 },
  { unique: true },
);

const intelligenceAgentLinkSchema = new Schema(
  {
    organization: { type: String, enum: ['AHA', 'AFC'], required: true },
    fubAccountId: { type: String, required: true },
    agentId: { type: Schema.Types.ObjectId, ref: 'Agent', required: true },
    fubUserId: { type: Number, required: true },
    audit: { type: [agentAuditSchema], default: [] },
  },
  { timestamps: true },
);

intelligenceAgentLinkSchema.index(
  { organization: 1, fubAccountId: 1, agentId: 1 },
  { unique: true },
);

const accessAuditSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: String, enum: ['AHA', 'AFC'], required: true },
    fubAccountId: { type: String, required: true },
    action: { type: String, enum: ['grant', 'revoke'], required: true },
    at: { type: Date, required: true },
    before: { type: String, enum: ['absent', 'granted', 'revoked'], required: true },
    after: { type: String, enum: ['granted', 'revoked'], required: true },
  },
  { _id: false },
);

const intelligenceAccessSchema = new Schema(
  {
    organization: { type: String, enum: ['AHA', 'AFC'], required: true },
    fubAccountId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revokedAt: { type: Date, default: null },
    audit: { type: [accessAuditSchema], default: [] },
  },
  { timestamps: true },
);

intelligenceAccessSchema.index(
  { organization: 1, fubAccountId: 1, userId: 1 },
  { unique: true },
);

export const IntelligenceLink = models.IntelligenceLink || model('IntelligenceLink', intelligenceLinkSchema);
export const IntelligenceAgentLink = models.IntelligenceAgentLink || model('IntelligenceAgentLink', intelligenceAgentLinkSchema);
export const FubDashboardAccess = models.FubDashboardAccess || model('FubDashboardAccess', intelligenceAccessSchema.clone());

export const IntelligenceAccess = models.IntelligenceAccess || model('IntelligenceAccess', intelligenceAccessSchema);

export type IntelligenceLinkRecord = {
  _id: Types.ObjectId;
  organization: 'AHA' | 'AFC';
  fubAccountId: string;
  referralId: Types.ObjectId;
  participantKey: string;
  fubPersonId: number | null;
};
