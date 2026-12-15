import type { FubReferralRoute } from '@/lib/referral-routing';
import type { FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import { Schema, model, models, Types } from 'mongoose';

export const MOCK_FUB_STEP_NAMES = [
  'resolve_customer',
  'assign_agent',
  'populate_fields',
  'add_note',
  'start_automation',
] as const;

export type MockFubStepName = (typeof MOCK_FUB_STEP_NAMES)[number];
export type MockFubStepStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'ambiguous'
  | 'skipped';
export type MockFubAttemptStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'partial_failure'
  | 'ambiguous';

const mockFubStepSchema = new Schema(
  {
    name: { type: String, enum: MOCK_FUB_STEP_NAMES, required: true },
    status: {
      type: String,
      enum: ['pending', 'running', 'succeeded', 'failed', 'ambiguous', 'skipped'],
      default: 'pending',
      required: true,
    },
    attempts: { type: Number, default: 0 },
    operationKey: { type: String, required: true },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null },
    result: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const mockFubSendAttemptSchema = new Schema(
  {
    fixtureRunId: { type: String, required: true },
    referralId: { type: Schema.Types.ObjectId, ref: 'Referral', required: true },
    approvalKey: { type: String, required: true },
    initiatedBy: { type: String, enum: ['inbound_email', 'admin'], default: 'admin' },
    actorId: {
      type: Schema.Types.ObjectId, ref: 'User',
      required(this: { initiatedBy?: string; earlyRoute?: string }): boolean {
        return this.initiatedBy !== 'inbound_email' || this.earlyRoute !== 'AHA_OOS';
      },
    },
    // If an admin pairs while the import is writing, complete that request after the link is saved.
    pairedRequest: {
      type: new Schema({
        actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        agentId: { type: Schema.Types.ObjectId, ref: 'Agent', required: true },
      }, { _id: false }),
    },
    intakeFinishedAt: { type: Date },
    customerName: { type: String, required: true },
    route: { type: String, enum: ['AHA', 'AHA_OOS', 'AGIT'] },
    earlyRoute: { type: String, enum: ['AHA', 'AHA_OOS', 'AGIT'] },
    selectedAgentId: { type: Schema.Types.ObjectId, ref: 'Agent', default: null, required(this: { earlyRoute?: FubReferralRoute }): boolean { return !this.earlyRoute; } },
    selectedAgentName: { type: String, default: '', required(this: { earlyRoute?: FubReferralRoute }): boolean { return !this.earlyRoute; } },
    consultantId: { type: String },
    contactUpdate: { type: Schema.Types.Mixed },
    selectionSource: { type: String, enum: ['auto', 'manual'], required: true },
    fubUserId: { type: Number, required: true },
    personId: { type: Number, default: null },
    status: {
      type: String,
      enum: ['pending', 'running', 'success', 'partial_failure', 'ambiguous'],
      default: 'pending',
      required: true,
    },
    steps: { type: [mockFubStepSchema], default: [] },
    approvedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

mockFubSendAttemptSchema.index({ fixtureRunId: 1, referralId: 1 }, { unique: true });

const mockFubNoteSchema = new Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    body: { type: String, required: true },
    referralUrl: { type: String },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const mockFubPersonSchema = new Schema(
  {
    fixtureRunId: { type: String, required: true },
    personId: { type: Number, required: true },
    referralId: { type: Schema.Types.ObjectId, ref: 'Referral', required: true },
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    assignedUserId: { type: Number, default: null },
    assignedLenderId: { type: Number, default: null },
    source: { type: String },
    tags: { type: [String], default: [] },
    fields: { type: Schema.Types.Mixed, default: {} },
    notes: { type: [mockFubNoteSchema], default: [] },
    automationEnrollments: {
      type: [new Schema({
        id: { type: Number, required: true },
        automationId: { type: Number, required: true },
        name: { type: String, required: true },
        status: { type: String, required: true },
      }, { _id: false })],
      default: [],
    },
    operationKeys: { type: [String], default: [] },
  },
  { timestamps: true },
);

mockFubPersonSchema.index({ fixtureRunId: 1, personId: 1 }, { unique: true });
mockFubPersonSchema.index({ fixtureRunId: 1, referralId: 1 }, { unique: true });

export type MockFubStepRecord = {
  name: MockFubStepName;
  status: MockFubStepStatus;
  attempts: number;
  operationKey: string;
  startedAt?: Date | null;
  completedAt?: Date | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  result?: Record<string, unknown> | null;
};

// Checkpoints for additions to a successful send. The original receipt stays immutable.
export type FubContactUpdateState = {
  revision: number;
  status: 'running' | 'success' | 'partial_failure' | 'ambiguous';
  at: Date;
  actorId: string;
  fields?: FubContactCustomFields;
  agentId?: string;
  agentRoute?: FubReferralRoute;
  consultantId?: string;
  noteSent?: boolean;
  transfer?: { userId: number; beganAt: Date; at: Date };
  auditPending?: boolean;
  review?: string;
};

export type MockFubSendAttemptRecord = {
  _id: Types.ObjectId;
  fixtureRunId: string;
  referralId: Types.ObjectId;
  approvalKey: string;
  initiatedBy?: 'inbound_email' | 'admin';
  intakeFinishedAt?: Date;
  actorId: Types.ObjectId | null;
  customerName: string;
  route?: FubReferralRoute;
  earlyRoute?: FubReferralRoute;
  consultantId?: string;
  contactUpdate?: FubContactUpdateState;
  selectedAgentId: Types.ObjectId | null;
  selectedAgentName: string;
  selectionSource: 'auto' | 'manual';
  fubUserId: number;
  personId?: number | null;
  status: MockFubAttemptStatus;
  steps: MockFubStepRecord[];
  approvedAt: Date;
  completedAt?: Date | null;
};

export const MockFubSendAttempt =
  models.MockFubSendAttempt || model('MockFubSendAttempt', mockFubSendAttemptSchema);
export const FubSendAttempt = models.FubSendAttempt || model('FubSendAttempt', mockFubSendAttemptSchema.clone());
export const MockFubPerson = models.MockFubPerson || model('MockFubPerson', mockFubPersonSchema);
