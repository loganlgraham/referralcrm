import { Schema, model, models } from 'mongoose';

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: [
        'note', 'status_change', 'email_response', 'email_delivery_failed', 'update_request_response',
        'nps_survey_completed', 'checkin_no_response_24h', 'referral_created', 'fee_breakdown_confirmed',
        'fee_breakdown_disputed', 'duplicate_referral', 'agent_reassignment_requested'
      ],
      required: true
    },
    duplicateReviewId: { type: Schema.Types.ObjectId, ref: 'InboundDuplicateReview' },
    referralId: { type: Schema.Types.ObjectId, ref: 'Referral', required: true },
    borrowerName: { type: String, required: true },
    actorRole: { type: String, required: true },
    actorName: { type: String, required: true },
    content: { type: String, required: true },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now }
  },
  { timestamps: false }
);

// Compound index for efficient queries
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index(
  { duplicateReviewId: 1, type: 1, userId: 1 },
  { unique: true, partialFilterExpression: { duplicateReviewId: { $type: 'objectId' } } }
);

export const Notification = models.Notification || model('Notification', notificationSchema);
