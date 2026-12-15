import type { FubReferralRoute } from '@/lib/referral-routing';
import {
  nextRunnableMockFubStep,
  summarizeMockFubSteps,
} from '@/lib/fub/mock-fub-journal';
import type { MockFubNoteInput } from '@/lib/fub/fub-send-policy';
import type { FubAuditPlaybookResult } from '@/lib/fub/automations';
import type { FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import type {
  MockFubSendAttemptRecord,
  MockFubStepName,
  MockFubStepRecord,
} from '@/models/mock-fub';

export type MockFubApprovalInput = {
  fixtureRunId: string;
  referralId: string;
  approvalKey: string;
  actorId: string | null;
  initiatedBy?: 'inbound_email' | 'admin';
  customer: {
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    phone: string;
  };
  route?: FubReferralRoute;
  earlyRoute?: FubReferralRoute;
  consultantId?: string;
  selectedAgentId: string | null;
  selectedAgentName: string;
  selectionSource: 'auto' | 'manual';
  fubUserId: number;
  tags?: string[];
  assignedLenderId?: number;
  leadSource?: 'AFC';
  existingPersonId: number | null;
  intakeFields: Record<string, string>;
  customFields?: FubContactCustomFields;
  note: MockFubNoteInput;
  mortgageConsultantNote?: MockFubNoteInput | null;
  referralNotesSummary?: MockFubNoteInput;
  allowReengagement?: boolean;
  reengagementNote?: MockFubNoteInput | null;
  startAuditPlaybook?: boolean;
};

export type FubContactUpdate = {
  personId: number;
  expectedOwnerId: number;
  intakeRoute?: 'AHA_OOS';
  mcTag?: string;
  route: FubReferralRoute;
  customFields: FubContactCustomFields;
  confirmedFields?: FubContactCustomFields;
  transferToUserId?: number;
  operationKey: string;
};

export type MockFubClient = {
  updateContact?(input: FubContactUpdate): Promise<void>;
  resolveCustomer(input: {
    earlyRoute?: FubReferralRoute;
    referralId: string;
    customer: MockFubApprovalInput['customer'];
    leadSource?: 'AFC';
    allowReengagement?: boolean;
    operationKey: string;
  }): Promise<{ personId: number; created: boolean; source?: string }>;
  assignAgent(input: {
    earlyRoute?: FubReferralRoute;
    personId: number;
    fubUserId: number;
    tags?: string[];
    assignedLenderId?: number;
    preserveExistingAssignment?: boolean;
    operationKey: string;
  }): Promise<{ previousUserId: number | null; assignedUserId: number; tags?: string[]; assignedLenderId?: number | null; assignmentPreserved?: boolean }>;
  populateFields(input: {
    earlyRoute?: FubReferralRoute;
    expectedOwnerId?: number;
    personId: number;
    fields: Record<string, string>;
    customFields?: FubContactCustomFields;
    tags?: string[];
    operationKey: string;
  }): Promise<{ populated: string[]; preserved: string[]; tags?: string[]; customFields?: FubContactCustomFields }>;
  addNote(input: {
    personId: number;
    note: MockFubNoteInput;
    operationKey: string;
  }): Promise<{ created: boolean }>;
  startAuditPlaybook?(input: {
    personId: number;
    operationKey: string;
  }): Promise<FubAuditPlaybookResult | { skipped: true; reason: string }>;
};

export type MockFubAttemptRepository = {
  getOrCreate(input: MockFubApprovalInput): Promise<MockFubSendAttemptRecord>;
  save(attempt: MockFubSendAttemptRecord): Promise<MockFubSendAttemptRecord>;
  claimStep(
    attemptId: string,
    stepName: MockFubStepName,
    at: Date,
  ): Promise<MockFubSendAttemptRecord | null>;
  markStaleRunningAmbiguous(
    attemptId: string,
    startedBefore: Date,
    at: Date,
  ): Promise<MockFubSendAttemptRecord | null>;
};

export class MockFubOperationError extends Error {
  constructor(
    readonly certainty: 'definitive' | 'ambiguous',
    readonly code: string,
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = 'MockFubOperationError';
  }
}

export class MockFubApprovalContextMismatchError extends Error {
  constructor() {
    super('The stored approval no longer matches the selected agent or mapping.');
    this.name = 'MockFubApprovalContextMismatchError';
  }
}

export type MockFubApprovalResult = {
  status: MockFubSendAttemptRecord['status'];
  personId: number | null;
  steps: MockFubStepRecord[];
  recovered: boolean;
};

function requirePersonId(attempt: MockFubSendAttemptRecord): number {
  if (!attempt.personId) {
    throw new MockFubOperationError(
      'ambiguous',
      'person_id_missing',
      'The mock customer result did not include a person ID.',
    );
  }
  return attempt.personId;
}

async function executeStep(
  stepName: MockFubStepName,
  step: MockFubStepRecord,
  input: MockFubApprovalInput,
  attempt: MockFubSendAttemptRecord,
  client: MockFubClient,
  checkpoint: () => Promise<void>,
): Promise<Record<string, unknown>> {
  const reengagement = attempt.steps.some(candidate => candidate.name === 'assign_agent'
    && candidate.status === 'succeeded' && candidate.result?.assignmentPreserved === true);
  switch (stepName) {
    case 'resolve_customer': {
      if (input.existingPersonId) {
        attempt.personId = input.existingPersonId;
        return { personId: input.existingPersonId, created: false, preservedLink: true };
      }
      const result = await client.resolveCustomer({
        ...(input.earlyRoute ? { earlyRoute: input.earlyRoute } : {}),
        referralId: input.referralId,
        customer: input.customer,
        ...(input.leadSource ? { leadSource: input.leadSource } : {}),
        ...(input.allowReengagement ? { allowReengagement: true } : {}),
        operationKey: step.operationKey,
      });
      attempt.personId = result.personId;
      return result;
    }
    case 'assign_agent':
      return client.assignAgent({
        ...(input.earlyRoute ? { earlyRoute: input.earlyRoute } : {}),
        personId: requirePersonId(attempt),
        fubUserId: input.fubUserId,
        ...(input.tags?.length ? { tags: input.tags } : {}),
        ...(input.assignedLenderId ? { assignedLenderId: input.assignedLenderId } : {}),
        ...(input.allowReengagement && attempt.steps.some(candidate => candidate.name === 'resolve_customer' && candidate.result?.created === false)
          ? { preserveExistingAssignment: true } : {}),
        operationKey: step.operationKey,
      });
    case 'populate_fields':
      if (reengagement && !Object.keys(input.customFields ?? {}).length) return { skipped: true, reason: 'reengagement' };
      return client.populateFields({
        ...(input.earlyRoute ? {
          earlyRoute: input.earlyRoute,
          expectedOwnerId: Number(attempt.steps.find(candidate => candidate.name === 'assign_agent')?.result?.assignedUserId),
        } : {}),
        personId: requirePersonId(attempt),
        fields: reengagement ? {} : input.intakeFields,
        ...(input.customFields ? { customFields: input.customFields } : {}),
        operationKey: step.operationKey,
      });
    case 'add_note': {
      if (reengagement) {
        if (!input.reengagementNote) return { skipped: true, reason: 'awaiting_mc' };
        return client.addNote({ personId: requirePersonId(attempt), note: input.reengagementNote, operationKey: step.operationKey });
      }
      // FUB displays the newest note first: send intake, consultant, then summary.
      // Persist each receipt before the next note so a definitive failure can retry
      // without duplicating the notes already confirmed by FUB.
      if (!step.result?.intakeNoteComplete) {
        const result = await client.addNote({
          personId: requirePersonId(attempt),
          note: input.note,
          operationKey: step.operationKey,
        });
        step.result = { ...result, intakeNoteComplete: true };
        if (input.mortgageConsultantNote || input.referralNotesSummary) await checkpoint();
      }
      if (input.mortgageConsultantNote && !step.result?.mortgageConsultantNoteComplete) {
        const result = await client.addNote({
          personId: requirePersonId(attempt),
          note: input.mortgageConsultantNote,
          operationKey: `${step.operationKey}:mortgage_consultant:add_note`,
        });
        step.result = { ...step.result, mortgageConsultantNoteComplete: true, mortgageConsultantNoteCreated: result.created };
        if (input.referralNotesSummary) await checkpoint();
      }
      if (input.referralNotesSummary && !step.result?.referralNotesSummaryComplete) {
        const result = await client.addNote({
          personId: requirePersonId(attempt),
          note: input.referralNotesSummary,
          operationKey: `${step.operationKey}:referral_notes_summary:add_note`,
        });
        step.result = { ...step.result, referralNotesSummaryComplete: true, referralNotesSummaryCreated: result.created };
      }
      return step.result;
    }
    case 'start_automation': {
      if (reengagement) return { skipped: true, reason: 'reengagement' };
      if (!input.startAuditPlaybook) return { skipped: true, reason: 'not_requested' };
      if (!client.startAuditPlaybook) {
        throw new MockFubOperationError('definitive', 'automation_unavailable', 'The new-lead audit playbook could not be started. Retry the handoff.');
      }
      return client.startAuditPlaybook({
        personId: requirePersonId(attempt),
        operationKey: step.operationKey,
      });
    }
    default: {
      const exhaustive: never = stepName;
      throw new Error(`Unhandled mock FUB step: ${exhaustive}`);
    }
  }
}

function cloneSteps(steps: readonly MockFubStepRecord[]): MockFubStepRecord[] {
  return steps.map((step) => ({ ...step }));
}

export async function runMockFubApproval(
  input: MockFubApprovalInput,
  dependencies: {
    repository: MockFubAttemptRepository;
    client: MockFubClient;
    now?: () => Date;
  },
): Promise<MockFubApprovalResult> {
  const now = dependencies.now ?? (() => new Date());
  let attempt = await dependencies.repository.getOrCreate(input);
  if (
    attempt.approvalKey !== input.approvalKey ||
    (attempt.selectedAgentId?.toString() ?? null) !== input.selectedAgentId ||
    attempt.earlyRoute !== input.earlyRoute ||
    attempt.fubUserId !== input.fubUserId
  ) {
    throw new MockFubApprovalContextMismatchError();
  }
  const initialStatus = attempt.status;

  if (attempt.status === 'running') {
    const currentTime = now();
    const reconciled = await dependencies.repository.markStaleRunningAmbiguous(
      String(attempt._id),
      new Date(currentTime.getTime() - 60_000),
      currentTime,
    );
    if (reconciled) attempt = reconciled;
  }

  if (
    attempt.status === 'success' ||
    attempt.status === 'ambiguous' ||
    attempt.status === 'running'
  ) {
    return {
      status: attempt.status,
      personId: attempt.personId ?? null,
      steps: cloneSteps(attempt.steps),
      recovered: false,
    };
  }

  let step = nextRunnableMockFubStep(attempt.steps);
  while (step) {
    const claimed = await dependencies.repository.claimStep(
      String(attempt._id),
      step.name,
      now(),
    );
    if (!claimed) {
      attempt = await dependencies.repository.getOrCreate(input);
      return {
        status: attempt.status,
        personId: attempt.personId ?? null,
        steps: cloneSteps(attempt.steps),
        recovered: false,
      };
    }
    attempt = claimed;
    step = attempt.steps.find((candidate) => candidate.name === step?.name) ?? null;
    if (!step) {
      throw new Error('Mock FUB journal lost the running step.');
    }

    const runningStep = step;
    try {
      const result = await executeStep(step.name, step, input, attempt, dependencies.client, async () => {
        runningStep.startedAt = now();
        await dependencies.repository.save(attempt);
      });
      step.status = result.skipped === true ? 'skipped' : 'succeeded';
      step.result = result;
      step.completedAt = now();
    } catch (error) {
      const operationError =
        error instanceof MockFubOperationError
          ? error
          : new MockFubOperationError(
              'ambiguous',
              'unknown_outcome',
              error instanceof Error ? error.message : 'Unknown mock FUB failure',
            );
      step.status = operationError.certainty === 'ambiguous' ? 'ambiguous' : 'failed';
      step.errorCode = operationError.code;
      step.errorMessage = operationError.message;
      step.completedAt = now();
    }

    attempt.status = summarizeMockFubSteps(attempt.steps);
    if (attempt.status === 'success') attempt.completedAt = now();
    attempt = await dependencies.repository.save(attempt);
    if (attempt.status === 'partial_failure' || attempt.status === 'ambiguous') break;
    step = nextRunnableMockFubStep(attempt.steps);
  }

  return {
    status: attempt.status,
    personId: attempt.personId ?? null,
    steps: cloneSteps(attempt.steps),
    recovered: initialStatus === 'partial_failure' && attempt.status === 'success',
  };
}
