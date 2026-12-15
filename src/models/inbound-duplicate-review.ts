import { Schema, model, models, type Model, type Types } from 'mongoose';

// The webhook builds this snapshot from parsed fields. The admin decision never
// takes referral data from the browser, or needs to fetch the email a second time.
export interface InboundDraft {
  _id: Types.ObjectId;
  borrower: { name: string; email: string; phone: string };
  clientType: 'Buyer' | 'Seller';
  loanFileNumber?: string;
  lender?: Types.ObjectId;
  notes: { authorRole: string; authorName: string; content: string }[];
  inboundEmail: { messageId: string; receivedAt: Date; from?: string };
}

export interface DuplicateReview {
  _id: Types.ObjectId;
  existingReferralId: Types.ObjectId;
  draft: InboundDraft;
  status: 'pending' | 'accepted' | 'rejected' | 'reassignment_requested';
  borrowerName: string;
  mcName?: string;
  agentName?: string;
  previousLoanNumber?: string;
  loanConflict?: boolean;
  processedAt?: Date;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  requestedAt?: Date;
  adminEmailedAt?: Date;
}

const reviewSchema = new Schema<DuplicateReview>({
  // Same stable id as the intake reservation, and the new referral if accepted.
  _id: { type: Schema.Types.ObjectId, required: true },
  existingReferralId: { type: Schema.Types.ObjectId, ref: 'Referral', required: true },
  draft: { type: Schema.Types.Mixed, required: true },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'reassignment_requested'],
    default: 'pending',
  },
  borrowerName: { type: String, required: true },
  mcName: String,
  agentName: String,
  previousLoanNumber: String,
  loanConflict: Boolean,
  processedAt: Date,
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
  requestedAt: Date,
  adminEmailedAt: Date,
}, { timestamps: true });

reviewSchema.index({ status: 1, createdAt: -1 });
reviewSchema.index({ existingReferralId: 1, 'draft.inboundEmail.receivedAt': -1 });

export const InboundDuplicateReview: Model<DuplicateReview> =
  models.InboundDuplicateReview || model('InboundDuplicateReview', reviewSchema);
