import { Schema, model, models } from 'mongoose';

const npsTokenSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ['lender', 'agent', 'survey'], required: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    otherPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    referralId: {
      type: Schema.Types.ObjectId,
      ref: 'Referral',
      required: true,
      index: true,
    },
    recipientEmail: { type: String, required: true },
    recipientName: { type: String, required: true },
    submitted: { type: Boolean, default: false },
    submittedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    // Legacy, single-target links remain valid until their original expiration.
    targetId: Schema.Types.ObjectId,
    score: { type: Number, default: null },
    // A joint purchase and sale have one invitation per distinct respondent.
    inviteKey: String,
    sentAt: Date,
    sendingAt: Date,
    sentBy: { type: Schema.Types.ObjectId, ref: 'User' },
    sendCount: { type: Number, default: 0 },
    recipientRole: { type: String, enum: ['agent', 'mc', 'client'] },
    recipientIsOtherAgent: Boolean,
    outcome: { type: String, enum: ['closed', 'unsuccessful'] },
    stage: { type: String, enum: ['closed', 'terminated', 'lost'] },
    agentId: { type: Schema.Types.ObjectId, ref: 'Agent' },
    otherAgentId: { type: Schema.Types.ObjectId, ref: 'Agent' },
    mcId: { type: Schema.Types.ObjectId, ref: 'LenderMC' },
    agentName: String,
    otherAgentName: String,
    mcName: String,
    agentSide: { type: String, enum: ['buy', 'sell', 'both'] },
    otherAgentSide: { type: String, enum: ['buy', 'sell', 'both'] },
    includeAgent: Boolean,
    includeOtherAgent: Boolean,
    includeMc: Boolean,
    agentNotUsed: Boolean,
    otherAgentNotUsed: Boolean,
    mcNotUsed: Boolean,
    agentScore: { type: Number, min: 0, max: 10 },
    otherAgentScore: { type: Number, min: 0, max: 10 },
    mcScore: { type: Number, min: 0, max: 10 },
    feedback: { type: String, maxlength: 4000 },
    agentFeedback: { type: String, maxlength: 2000 },
    otherAgentFeedback: { type: String, maxlength: 2000 },
    agentLimitedContact: Boolean,
    otherAgentLimitedContact: Boolean,
    mcFeedback: { type: String, maxlength: 2000 },
    willingness: { type: String, enum: ['yes', 'maybe', 'no'] },
    otherWillingness: { type: String, enum: ['yes', 'maybe', 'no'] },
  },
  { timestamps: true },
);

npsTokenSchema.index(
  { inviteKey: 1 },
  { unique: true, partialFilterExpression: { inviteKey: { $type: 'string' } } },
);
npsTokenSchema.index({ agentId: 1, submitted: 1 });
npsTokenSchema.index({ otherAgentId: 1, submitted: 1 });
npsTokenSchema.index({ mcId: 1, submitted: 1 });
export const NPSToken = models.NPSToken || model('NPSToken', npsTokenSchema);
