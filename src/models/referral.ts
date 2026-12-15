import { Schema, model, models, Types } from 'mongoose';

import {
  DEFAULT_AGENT_COMMISSION_BPS,
  DEFAULT_REFERRAL_FEE_BPS,
  LOST_REASON_SOURCE_VALUES,
  LOST_REASON_VALUES,
  type LostReason,
  type LostReasonSource,
  REFERRAL_STATUSES,
  REFERRAL_STATUS_VALUES,
  REFERRAL_TIMELINE_VALUES
} from '@/constants/referrals';
import { normalizePhoneNumber } from '@/utils/phone-utils';

export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export interface AuditEntry {
  actorId: Types.ObjectId;
  actorRole: string;
  field: string;
  previousValue: unknown;
  newValue: unknown;
  timestamp: Date;
  ip?: string;
}

const attachmentSchema = new Schema(
  {
    name: String,
    url: String,
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const auditSchema = new Schema<AuditEntry>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String },
    field: String,
    previousValue: Schema.Types.Mixed,
    newValue: Schema.Types.Mixed,
    timestamp: { type: Date, default: Date.now },
    ip: String
  },
  { _id: false }
);

const referralNoteSchema = new Schema(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: false },
    authorName: { type: String, required: true },
    authorRole: { type: String, required: true },
    content: { type: String, required: true },
    hiddenFromAgent: { type: Boolean, default: false },
    hiddenFromMc: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    emailedTargets: { type: [String], enum: ['agent', 'mc', 'admin'], default: [] },
    pinned: { type: Boolean, default: false },
    pinnedAt: { type: Date, default: null }
  },
  { _id: true }
);

const inboundEmailSchema = new Schema(
  {
    messageId: { type: String, required: true },
    routeHint: { type: String },
    channel: { type: String, enum: ['AHA', 'AHA_OOS'] },
    receivedAt: { type: Date, default: Date.now },
    from: { type: String },
    subject: { type: String }
  },
  { _id: false }
);

const manualTaskSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    dueAt: { type: String, default: null },
    priority: { type: String, required: true },
    category: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const DealSchema = new Schema({
  loanAmount: Number,
  loanType: String,
  status: {
    type: String,
    enum: ['active', 'closed', 'lost'],
    default: 'active',
  },
  commission: Number,
  closeDate: Date,
});

function requiresManualIntakeField(this: { inboundEmail?: { messageId?: string } | null }) {
  return !this.inboundEmail?.messageId;
}

const referralSchema = new Schema(
  {
    source: { type: String, trim: true, default: '' },
    endorser: { type: String, default: '' },
    clientType: {
      type: String,
      enum: ['Seller', 'Buyer', 'Both'],
      required(this: { isNew: boolean }) {
        return this.isNew;
      }
    },
    borrower: {
      firstName: { type: String, default: '', trim: true },
      lastName: { type: String, default: '', trim: true },
      name: { type: String, required: requiresManualIntakeField },
      email: { type: String, index: true, required: requiresManualIntakeField },
      phone: { type: String, required: requiresManualIntakeField },
      // Normalized 10-digit phone used for indexed duplicate lookup. Kept in
      // sync by the pre-save / pre-findOneAndUpdate hooks below. Legacy docs
      // without this field won't be detected as phone duplicates until they
      // are next touched — matching prior partial behavior — but any new
      // writes are covered.
      phoneDigits: { type: String, default: null },
    },
    lookingInZip: {
      type: String,
      index: true,
      required(this: { isNew: boolean; inboundEmail?: { messageId?: string } }) {
        return this.isNew && !this.inboundEmail?.messageId;
      }
    },
    lookingInZips: { type: [String], default: [] },
    borrowerCurrentAddress: { type: String, default: '' },
    propertyAddress: { type: String, default: '' },
    propertyCity: { type: String, default: '' },
    propertyState: { type: String, default: '' },
    propertyPostalCode: { type: String, default: '' },
    dealSide: {
      type: String,
      enum: ['buy', 'sell'],
      default: 'buy',
    },
    stageOnTransfer: { type: String, default: 'Pre-approval TBD' },
    initialNotes: { type: String, default: '' },
    loanFileNumber: {
      type: String,
      required(this: { isNew: boolean; origin?: string; inboundEmail?: { messageId?: string } }) {
        return this.isNew && this.origin !== 'agent' && !this.inboundEmail?.messageId;
      }
    },
    assignedAgent: { type: Schema.Types.ObjectId, ref: 'Agent', index: true },
    buySideAgent: { type: Schema.Types.ObjectId, ref: 'Agent', index: true },
    sellSideAgent: { type: Schema.Types.ObjectId, ref: 'Agent', index: true },
    status: {
      type: String,
      enum: REFERRAL_STATUS_VALUES,
      default: 'New Lead',
      index: true
    },
    buyStatus: {
      type: String,
      enum: REFERRAL_STATUS_VALUES,
      default: 'New Lead',
    },
    // The aggregate loss reason and SLA timestamps can belong to the sale.
    buyLostReason: { type: String, enum: LOST_REASON_VALUES },
    buyContactAttempted: { type: Boolean, default: false },
    sellStatus: {
      type: String,
      enum: REFERRAL_STATUS_VALUES,
      default: 'New Lead',
    },
    statusLastUpdated: { type: Date, default: Date.now },
    lostReason: { type: String, enum: LOST_REASON_VALUES, default: null },
    lostReasonSource: { type: String, enum: LOST_REASON_SOURCE_VALUES, default: null },
    loanType: String,
    preApprovalAmountCents: { type: Number, default: 0 },
    estPurchasePriceCents: { type: Number, default: 0 },
    commissionBasisPoints: { type: Number, default: DEFAULT_AGENT_COMMISSION_BPS },
    referralFeeBasisPoints: { type: Number, default: DEFAULT_REFERRAL_FEE_BPS },
    closedPriceCents: { type: Number, default: 0 },
    referralFeeDueCents: { type: Number, default: 0 },
    notes: { type: [referralNoteSchema], default: [] },
    attachments: [attachmentSchema],
    inboundEmail: inboundEmailSchema,
    manualTasks: { type: [manualTaskSchema], default: [] },
    audit: [auditSchema],
    lostAssignments: [
      {
        agent: { type: Schema.Types.ObjectId, ref: 'Agent' },
        lostAt: { type: Date, default: Date.now },
        reason: { type: String, default: 'reassigned' }
      }
    ],
    lender: { type: Schema.Types.ObjectId, ref: 'LenderMC' },
    buyer: { type: Schema.Types.ObjectId, ref: 'Buyer' },
    sla: {
      firstAgentAttemptAt: Date,
      firstSuccessfulContactAt: Date,
      timeToFirstAgentAttemptHours: { type: Number, default: null },
      timeToFirstAgentContactHours: { type: Number, default: null },
      timeToAssignmentHours: { type: Number, default: null },
      daysToContract: { type: Number, default: null },
      daysToClose: { type: Number, default: null },
      contractToCloseMinutes: { type: Number, default: null },
      closedToPaidMinutes: { type: Number, default: null },
      previousContractToCloseMinutes: { type: Number, default: null },
      previousClosedToPaidMinutes: { type: Number, default: null },
      lastPairedAt: { type: Date, default: null },
      lastUnderContractAt: { type: Date, default: null },
      lastClosedAt: { type: Date, default: null },
      lastPaidAt: { type: Date, default: null }
    },
    org: { type: String, enum: ['AFC', 'AHA'], default: 'AFC' },
    ahaBucket: {
      type: String,
      enum: ['AHA', 'AHA_OOS'],
      default: null,
    },
    agentSelectionSource: {
      type: String,
      enum: ['auto', 'manual'],
      default: null,
    },
    agentSuggestion: {
      agentId: { type: Schema.Types.ObjectId, ref: 'Agent', default: null },
      agentName: { type: String, default: null },
      policyVersion: { type: String, default: null },
      provisional: { type: Boolean, default: false },
      reasons: { type: [String], default: [] },
      status: {
        type: String,
        enum: ['applied', 'none', 'skipped'],
        default: null,
      },
      skippedReason: { type: String, default: null },
      updatedAt: { type: Date, default: null },
    },
    origin: {
      type: String,
      enum: ['agent', 'mc', 'admin'],
      default: 'admin',
    },
    timeline: {
      type: String,
      enum: REFERRAL_TIMELINE_VALUES,
      default: 'not_specified',
      index: true,
    },
    autoUpdateRemindersEnabled: { type: Boolean, default: false },
    surveySkips: {
      select: false,
      type: [{
        _id: false,
        dealId: { type: String, required: true },
        skippedAt: { type: Date, required: true },
        skippedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      }],
      default: undefined,
    },
    lastAutoReminderSentAt: { type: Date, default: null },
    lastManualReminderSentAt: { type: Date, default: null },
    lastUpdateRequestResponseNotifiedAt: { type: Date, default: null },
    lastNoResponse24hNotifiedAt: { type: Date, default: null },
    // Internal maintenance cursor; updates must use timestamps: false.
    closingTasksReconciledAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    referralDate: { type: Date, default: null },
    deals: [DealSchema], // Ensure this is an array
  },
  {
    timestamps: true
  }
);

referralSchema.index({ 'borrower.email': 1, createdAt: 1 }, { unique: true });
referralSchema.index({ loanFileNumber: 1 }, { unique: true, partialFilterExpression: { loanFileNumber: { $type: 'string', $gt: '' } } });
referralSchema.index(
  { 'inboundEmail.messageId': 1 },
  {
    unique: true,
    partialFilterExpression: { 'inboundEmail.messageId': { $type: 'string' } }
  }
);

// Text index for fast full-text search on searchable fields
referralSchema.index(
  {
    'borrower.name': 'text',
    'borrower.email': 'text',
    'borrower.phone': 'text',
    loanFileNumber: 'text'
  },
  {
    name: 'search_text_index',
    weights: {
      'borrower.name': 10,
      'borrower.email': 5,
      loanFileNumber: 5,
      'borrower.phone': 3
    }
  }
);

// Compound indexes for optimized search queries
referralSchema.index({ deletedAt: 1, 'borrower.name': 1 });
referralSchema.index({ deletedAt: 1, 'borrower.email': 1 });
referralSchema.index({ deletedAt: 1, loanFileNumber: 1 });
referralSchema.index({ deletedAt: 1, status: 1, createdAt: -1 });
referralSchema.index({ deletedAt: 1, referralDate: 1 });
referralSchema.index({ closingTasksReconciledAt: 1, _id: 1 });
// Partial index supports the duplicate-phone lookup without forcing legacy
// docs to backfill before queries work. `findOne` on `borrower.phoneDigits`
// is O(log n) regardless of collection size.
referralSchema.index(
  { 'borrower.phoneDigits': 1 },
  {
    partialFilterExpression: { 'borrower.phoneDigits': { $type: 'string' } },
  }
);

referralSchema.pre('save', function syncPhoneDigits(next) {
  const doc = this as unknown as {
    isModified: (path: string) => boolean;
    borrower?: { phone?: string | null; phoneDigits?: string | null };
  };
  if (doc.borrower && (doc.isModified('borrower.phone') || doc.isModified('borrower'))) {
    doc.borrower.phoneDigits = normalizePhoneNumber(doc.borrower.phone ?? null);
  }
  next();
});

function syncPhoneDigitsOnUpdate(this: {
  getUpdate: () => Record<string, unknown> | null;
  setUpdate: (update: Record<string, unknown>) => void;
}): void {
  const update = (this.getUpdate?.() ?? {}) as Record<string, unknown>;
  if (!update || typeof update !== 'object') return;

  const applySet = (setObj: Record<string, unknown>) => {
    let nextPhone: string | null | undefined;
    if (typeof setObj['borrower.phone'] === 'string') {
      nextPhone = setObj['borrower.phone'] as string;
    } else if (
      setObj.borrower &&
      typeof setObj.borrower === 'object' &&
      'phone' in (setObj.borrower as Record<string, unknown>)
    ) {
      nextPhone = (setObj.borrower as { phone?: string | null }).phone ?? null;
    }
    if (nextPhone !== undefined) {
      const digits = normalizePhoneNumber(nextPhone);
      if ('borrower.phone' in setObj) {
        setObj['borrower.phoneDigits'] = digits;
      } else if (setObj.borrower && typeof setObj.borrower === 'object') {
        (setObj.borrower as Record<string, unknown>).phoneDigits = digits;
      }
    }
  };

  if (update.$set && typeof update.$set === 'object') {
    applySet(update.$set as Record<string, unknown>);
  }
  // Top-level fields on findOneAndUpdate without $set
  applySet(update);
  this.setUpdate?.(update);
}

referralSchema.pre('findOneAndUpdate', syncPhoneDigitsOnUpdate);
referralSchema.pre('updateOne', syncPhoneDigitsOnUpdate);
referralSchema.pre('updateMany', syncPhoneDigitsOnUpdate);

export interface ReferralDocument {
  _id: Types.ObjectId;
  createdAt: Date;
  source: string;
  borrower: {
    firstName?: string;
    lastName?: string;
    name: string;
    email: string;
    phone: string;
  };
  endorser?: string;
  clientType: 'Seller' | 'Buyer' | 'Both';
  lookingInZip: string;
  lookingInZips?: string[];
  borrowerCurrentAddress?: string;
  propertyAddress?: string;
  propertyCity?: string;
  propertyState?: string;
  propertyPostalCode?: string;
  stageOnTransfer?: string;
  initialNotes?: string;
  loanFileNumber: string;
  assignedAgent?: Types.ObjectId;
  buySideAgent?: Types.ObjectId | null;
  sellSideAgent?: Types.ObjectId | null;
  status: ReferralStatus;
  buyStatus?: ReferralStatus;
  buyLostReason?: LostReason | null;
  buyContactAttempted?: boolean;
  sellStatus?: ReferralStatus;
  statusLastUpdated?: Date;
  lostReason?: LostReason | null;
  lostReasonSource?: LostReasonSource | null;
  loanType?: string;
  preApprovalAmountCents?: number;
  estPurchasePriceCents?: number;
  commissionBasisPoints?: number;
  referralFeeBasisPoints?: number;
  dealSide?: 'buy' | 'sell';
  referralFeeDueCents?: number;
  sla?: {
    firstAgentAttemptAt?: Date | null;
    firstSuccessfulContactAt?: Date | null;
    timeToFirstAgentAttemptHours?: number | null;
    timeToFirstAgentContactHours?: number | null;
    timeToAssignmentHours?: number | null;
    daysToContract?: number | null;
    daysToClose?: number | null;
    contractToCloseMinutes?: number | null;
    closedToPaidMinutes?: number | null;
    previousContractToCloseMinutes?: number | null;
    previousClosedToPaidMinutes?: number | null;
    lastPairedAt?: Date | null;
    lastUnderContractAt?: Date | null;
    lastClosedAt?: Date | null;
    lastPaidAt?: Date | null;
  } | null;
  notes?: {
    _id: Types.ObjectId;
    author?: Types.ObjectId;
    authorName: string;
    authorRole: string;
    content: string;
    hiddenFromAgent?: boolean;
    hiddenFromMc?: boolean;
    createdAt: Date;
    emailedTargets?: ('agent' | 'mc' | 'admin')[];
    pinned?: boolean;
    pinnedAt?: Date | null;
  }[];
  lender?: Types.ObjectId;
  org: 'AFC' | 'AHA';
  ahaBucket?: 'AHA' | 'AHA_OOS' | null;
  agentSelectionSource?: 'auto' | 'manual' | null;
  agentSuggestion?: {
    agentId?: Types.ObjectId | null;
    agentName?: string | null;
    policyVersion?: string | null;
    provisional?: boolean;
    reasons?: string[];
    status?: 'applied' | 'none' | 'skipped' | null;
    skippedReason?: string | null;
    updatedAt?: Date | null;
  } | null;
  origin?: 'agent' | 'mc' | 'admin';
  timeline?: 'asap' | '1-3_months' | '3-6_months' | '6-12_months' | '12+_months' | 'not_specified';
  autoUpdateRemindersEnabled?: boolean;
  lastAutoReminderSentAt?: Date | null;
  lastManualReminderSentAt?: Date | null;
  lastUpdateRequestResponseNotifiedAt?: Date | null;
  lastNoResponse24hNotifiedAt?: Date | null;
  closingTasksReconciledAt?: Date | null;
  deletedAt?: Date;
  referralDate?: Date | null;
  audit?: AuditEntry[];
  lostAssignments?: {
    agent?: Types.ObjectId;
    lostAt: Date;
    reason?: string;
  }[];
  manualTasks?: {
    id: string;
    title: string;
    message: string;
    dueAt?: string | null;
    priority: string;
    category: string;
    createdAt: string;
  }[];
  inboundEmail?: {
    messageId: string;
    routeHint?: string;
    channel?: 'AHA' | 'AHA_OOS' | null;
    receivedAt?: Date;
    from?: string;
    subject?: string;
  };
}

export const Referral = models.Referral || model<ReferralDocument>('Referral', referralSchema);
