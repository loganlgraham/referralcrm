import { fubReferralRoute, routingAgent } from '@/lib/referral-routing';
import { createLiveFubClient, getFubAgentChoices, liveFubEnabled, readIntakeForHandoff } from '@/lib/server/live-fub-handoff';
import { createHash } from 'node:crypto';
import { buildFubReengagementNote, buildMortgageConsultantNote, resolveMortgageConsultant } from '@/lib/server/fub-mortgage-consultants';
import { buildFubContactCustomFields, type FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import type { MockFubNoteInput } from '@/lib/fub/fub-send-policy';
import { buildReferralNotesSummary, summarizeFubReferralNotes } from '@/lib/server/fub-referral-notes';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';
import { extractFubMcTag } from '@/lib/fub/mc-tag';

import { Types } from 'mongoose';
import type { Session } from 'next-auth';
import { authorizeFubViewer } from '@/lib/server/intelligence-viewer';
import type { PairedHandoff } from '@/lib/fub/paired-handoff';

import {
  storedAccountStatus,
  VERIFIED_FUB_ACCOUNT_ID,
} from '@/lib/intelligence/access-control';
import { createMockFubClient, type MockFubBehavior } from '@/lib/fub/mock-fub-client';
import {
  buildFubIntakeFields,
  buildFubIntakeSummary,
  AHA_OOS_FUB_ASSIGNEE,
  fubAssignmentTags,
  shouldStartFubAudit,
  AFC_FUB_LENDER_ID,
  resolveOosFubMapping,
  resolveVerifiedAgentMapping,
} from '@/lib/fub/fub-send-policy';
import {
  MockFubApprovalContextMismatchError,
  MockFubOperationError,
  runMockFubApproval,
  type MockFubApprovalResult,
} from '@/lib/fub/mock-fub-orchestrator';
import { canUseMockFubFixture } from '@/lib/server/fixture-safety';
import {
  createMongooseMockFubAttemptRepository,
  createMongooseMockFubPersonRepository,
} from '@/lib/server/mock-fub-store';
import { IntelligenceAgentLink, IntelligenceLink } from '@/models/intelligence-link';
import {
  FubSendAttempt,
  MockFubSendAttempt,
  type MockFubAttemptStatus,
  type MockFubSendAttemptRecord,
} from '@/models/mock-fub';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

export type MockFubMappingState = 'ready' | 'missing' | 'ambiguous';

export type MockFubApprovalPreview = {
  customerName: string;
  selectedAgentName: string;
  fubAssigneeName?: string;
  selectionSource: 'auto' | 'manual';
  mappingState: MockFubMappingState;
  existingPersonId: number | null;
  approvalKey: string;
  attemptStatus: MockFubAttemptStatus | null;
};

type MockFubServiceError = {
  ok: false;
  status: 400 | 403 | 404 | 409 | 503;
  code:
    | 'fixture_unavailable'
    | 'not_admin'
    | 'not_found'
    | 'designation_missing'
    | 'directory_unavailable'
    | 'agent_missing'
    | 'mapping_missing'
    | 'mapping_ambiguous'
    | 'approval_changed'
    | 'not_paired';
  message: string;
};

export type MockFubPreviewResult =
  | { ok: true; preview: MockFubApprovalPreview }
  | MockFubServiceError;

export type MockFubApprovalServiceResult =
  | { ok: true; result: MockFubApprovalResult }
  | MockFubServiceError;

type LoadedApproval = {
  referralId: string;
  customer: {
    firstName: string;
    lastName: string;
    name: string;
    email: string;
    phone: string;
  };
  selectedAgentId: string;
  selectedAgentName: string;
  fubAssigneeName: string;
  tags: string[];
  startAuditPlaybook: boolean;
  selectionSource: 'auto' | 'manual';
  fubUserId: number | null;
  mappingState: MockFubMappingState;
  existingPersonId: number | null;
  linkRemoved: boolean;
  status: string;
  intakeFields: Record<string, string>;
  customFields: FubContactCustomFields;
  leadSource?: 'AFC';
  mortgageConsultantNote: MockFubNoteInput | null;
  referralNotesSummary: MockFubNoteInput;
  allowReengagement: boolean;
  reengagementNote: MockFubNoteInput | null;
  inboundMessageId?: string;
};

function serviceError(
  status: MockFubServiceError['status'],
  code: MockFubServiceError['code'],
  message: string,
): MockFubServiceError {
  return { ok: false, status, code, message };
}

function populatedId(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const record = value as { _id?: unknown };
    if (record._id) return String(record._id);
  }
  return String(value);
}

function populatedName(value: unknown): string {
  if (value && typeof value === 'object') {
    const name = (value as { name?: unknown }).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return 'Selected agent';
}

function handoffStage(referral: { clientType?: unknown; buyStatus?: unknown; status?: unknown }): string {
  return String(referral.clientType === 'Both' ? referral.buyStatus ?? referral.status : referral.status);
}

type HandoffContext = {
  referralId: string;
  referral: Record<string, any>;
  customerLink: { fubPersonId?: number | null } | null;
  attempt: Pick<MockFubSendAttemptRecord, '_id' | 'status' | 'approvalKey' | 'personId' |
    'selectedAgentId' | 'selectedAgentName' | 'selectionSource' | 'fubUserId'> | null;
};

async function loadHandoffContext(
  referralId: string,
  actorId: string,
): Promise<HandoffContext | MockFubServiceError> {
  if (!liveFubEnabled() && !canUseMockFubFixture()) {
    return serviceError(
      503,
      'fixture_unavailable',
      'Sending to Follow Up Boss is unavailable here.',
    );
  }
  if (!Types.ObjectId.isValid(actorId) || !Types.ObjectId.isValid(referralId)) {
    return serviceError(404, 'not_found', 'Referral not found.');
  }

  const actor = await User.findById(actorId)
    .select('role disabled active status')
    .lean<{
      role?: string | null;
      disabled?: boolean;
      active?: boolean;
      status?: string | null;
    } | null>();
  if (!actor || actor.role !== 'admin' || storedAccountStatus(actor) !== 'active') {
    return serviceError(403, 'not_admin', 'Only an active admin can approve this send.');
  }

  const live = liveFubEnabled();
  const id = new Types.ObjectId(referralId);
  const [referral, customerLink, attempt] = await Promise.all([
    Referral.findById(referralId)
      .select(
        'borrower inboundEmail endorser clientType preApprovalAmountCents estPurchasePriceCents propertyAddress propertyCity propertyState propertyPostalCode initialNotes notes timeline lender source loanFileNumber lookingInZip lookingInZips borrowerCurrentAddress loanType stageOnTransfer org origin ahaBucket assignedAgent buySideAgent sellSideAgent agentSelectionSource status buyStatus sellStatus deletedAt',
      )
      .populate('lender', 'name email phone')
      .populate('assignedAgent buySideAgent sellSideAgent', 'name email phone ahaDesignation')
      .lean<Record<string, any> | null>(),
    IntelligenceLink.findOne({
      organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID, referralId: id, participantKey: 'borrower',
    }).select('fubPersonId').lean<HandoffContext['customerLink']>(),
    (live ? FubSendAttempt : MockFubSendAttempt).findOne({
      fixtureRunId: live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID,
      referralId: id,
    }).select('status approvalKey selectedAgentId selectedAgentName selectionSource fubUserId personId')
      .lean<HandoffContext['attempt']>(),
  ]);
  if (!referral || referral.deletedAt) {
    return serviceError(404, 'not_found', 'Referral not found.');
  }
  return { referralId, referral, customerLink, attempt };
}

async function resolveDestination(useCoordinator: boolean, selectedAgentId: string) {
  if (useCoordinator) {
    if (liveFubEnabled()) {
      const directory = await getFubAgentChoices().catch(() => null);
      return directory ? resolveOosFubMapping(directory) : null;
    }
    // No live directory lookup or live ID in the isolated fixture.
    if (!canUseMockFubFixture()) return null;
    return resolveOosFubMapping([{ id: 73, name: AHA_OOS_FUB_ASSIGNEE }]);
  }

  const links = await IntelligenceAgentLink.find({
    organization: 'AHA',
    fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
  })
    .select('agentId fubUserId audit')
    .lean<
      Array<{
        agentId: unknown;
        fubUserId?: number;
        audit?: Array<{
          action?: string;
          nextPersonId?: number | null;
        }>;
      }>
    >();
  return resolveVerifiedAgentMapping(
    links.map((link) => {
      const latestAudit = link.audit?.at(-1);
      return {
        agentId: String(link.agentId),
        fubUserId: Number(link.fubUserId),
        auditedFubUserId:
          (latestAudit?.action === 'link' || latestAudit?.action === 'correct') &&
          Number.isSafeInteger(latestAudit.nextPersonId)
            ? (latestAudit.nextPersonId ?? null)
            : null,
      };
    }),
    selectedAgentId,
  );
}

async function prepareApproval({ referralId, referral, customerLink }: HandoffContext): Promise<LoadedApproval | MockFubServiceError> {
  const selectedAgent = routingAgent(referral);
  const selectedAgentId = populatedId(selectedAgent);
  if (!selectedAgentId) {
    return serviceError(409, 'agent_missing', 'Assign an agent before pushing to FUB.');
  }
  const route = fubReferralRoute(referral);
  if (!route) {
    return serviceError(409, 'designation_missing', 'Set the assigned agent’s designation to AHA, AHA OOS or AGIT before pushing to FUB.');
  }

  const useCoordinator = route !== 'AHA';
  const mapping = await resolveDestination(useCoordinator, selectedAgentId);
  if (!mapping) {
    return serviceError(503, 'directory_unavailable', 'Could not check the Follow Up Boss agent directory. Try again.');
  }
  if (customerLink?.fubPersonId != null &&
      (!Number.isSafeInteger(customerLink.fubPersonId) || customerLink.fubPersonId <= 0)) {
    return serviceError(409, 'approval_changed', 'Check the linked FUB customer ID before sending.');
  }

  const borrower = referral.borrower ?? {};
  return {
    referralId,
    customer: {
      firstName: String(borrower.firstName ?? ''),
      lastName: String(borrower.lastName ?? ''),
      name: String(borrower.name ?? 'Customer'),
      email: String(borrower.email ?? ''),
      phone: String(borrower.phone ?? ''),
    },
    selectedAgentId,
    selectedAgentName: populatedName(selectedAgent),
    fubAssigneeName: useCoordinator ? AHA_OOS_FUB_ASSIGNEE : populatedName(selectedAgent),
    tags: fubAssignmentTags(route),
    startAuditPlaybook: shouldStartFubAudit(route, handoffStage(referral)),
    leadSource: route === 'AHA' ? 'AFC' : undefined,
    mortgageConsultantNote: buildMortgageConsultantNote(referralId, referral.lender, referral.source) ?? {
      key: `referrio-mortgage-consultant:${referralId}`,
      label: 'Mortgage consultant contact information',
      body: 'Mortgage consultant contact information has not been provided.',
    },
    referralNotesSummary: buildReferralNotesSummary(referralId, referral.notes),
    allowReengagement: route === 'AHA',
    reengagementNote: buildFubReengagementNote(referralId, String(borrower.firstName || '').trim() || String(borrower.name || '').trim().split(/\s+/)[0], referral.lender, referral.source),
    selectionSource: referral.agentSelectionSource === 'manual' ? 'manual' : 'auto',
    fubUserId: mapping.state === 'ready' ? mapping.fubUserId : null,
    mappingState: mapping.state,
    existingPersonId:
      typeof customerLink?.fubPersonId === 'number' ? customerLink.fubPersonId : null,
    linkRemoved: customerLink != null && customerLink.fubPersonId == null,
    status: handoffStage(referral),
    inboundMessageId: referral.inboundEmail?.messageId,
    customFields: buildFubContactCustomFields({
      route,
      mortgageConsultant: resolveMortgageConsultant(referral.lender, referral.source),
      outOfStateAgent: selectedAgent && typeof selectedAgent === 'object' ? {
        name: 'name' in selectedAgent && typeof selectedAgent.name === 'string' ? selectedAgent.name : null,
        email: 'email' in selectedAgent && typeof selectedAgent.email === 'string' ? selectedAgent.email : null,
        phone: 'phone' in selectedAgent && typeof selectedAgent.phone === 'string' ? selectedAgent.phone : null,
      } : null,
    }),
    intakeFields: {
      ...Object.fromEntries(Object.entries({
        firstName: borrower.firstName || String(borrower.name || '').split(/\s+/)[0],
        lastName: borrower.lastName || String(borrower.name || '').split(/\s+/).slice(1).join(' '),
        borrowerEmail: borrower.email, borrowerPhone: borrower.phone, endorser: referral.endorser,
        clientType: referral.clientType, timeline: referral.timeline, initialNotes: referral.initialNotes,
        mortgageConsultant: referral.lender?.name, agent: populatedName(selectedAgent),
        propertyAddress: referral.propertyAddress, propertyCity: referral.propertyCity, propertyState: referral.propertyState,
        propertyPostalCode: referral.propertyPostalCode,
        estimatedPurchasePrice: referral.estPurchasePriceCents != null ? String(referral.estPurchasePriceCents / 100) : null,
        preApprovalAmount: referral.preApprovalAmountCents != null ? String(referral.preApprovalAmountCents / 100) : null,
      }).filter((entry): entry is [string,string] => typeof entry[1] === 'string' && entry[1].trim() !== '')),
      ...buildFubIntakeFields({
      source: referral.source,
      loanFileNumber: referral.loanFileNumber,
      lookingInZip: referral.lookingInZip,
      lookingInZips: referral.lookingInZips,
      borrowerCurrentAddress: referral.borrowerCurrentAddress,
      loanType: referral.loanType,
      stageOnTransfer: referral.stageOnTransfer,
    }),
    },
  };
}

function publicPreview(loaded: LoadedApproval): MockFubApprovalPreview {
  return {
    customerName: loaded.customer.name,
    selectedAgentName: loaded.selectedAgentName,
    fubAssigneeName: loaded.fubAssigneeName,
    selectionSource: loaded.selectionSource,
    mappingState: loaded.mappingState,
    existingPersonId: loaded.existingPersonId,
    approvalKey: approvalFingerprint(loaded),
    attemptStatus: null,
  };
}

function approvalFingerprint(loaded: LoadedApproval): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        referralId: loaded.referralId,
        customerEmail: loaded.customer.email,
        customerPhone: loaded.customer.phone,
        selectedAgentId: loaded.selectedAgentId,
        fubUserId: loaded.fubUserId,
        tags: loaded.tags,
        leadSource: loaded.leadSource,
        existingPersonId: loaded.existingPersonId,
      }),
    )
    .digest('hex');
}

// The journal stores the original approval hash. A first send may itself have
// linked the resolved customer. Only that change may be ignored on a retry.
function matchesApproval(loaded: LoadedApproval, key: string, personId?: number | null): boolean {
  if (personId && (loaded.linkRemoved || (loaded.existingPersonId && loaded.existingPersonId !== personId))) {
    return false;
  }
  return key === approvalFingerprint(loaded) ||
    (personId != null && personId === loaded.existingPersonId &&
      key === approvalFingerprint({ ...loaded, existingPersonId: null }));
}

export async function readMockFubApprovalPreview(input: {
  referralId: string;
  actorId: string;
}): Promise<MockFubPreviewResult> {
  const context = await loadHandoffContext(input.referralId, input.actorId);
  if ('ok' in context) return context;
  const { attempt, customerLink, referral } = context;
  // A completed send is a receipt, even if the agent has since been removed
  // or the FUB directory is down. The customer link can be corrected separately.
  if (attempt?.status === 'success') {
    return { ok: true, preview: {
      attemptStatus: 'success',
      approvalKey: attempt.approvalKey,
      customerName: String(referral.borrower?.name ?? 'Customer'),
      selectedAgentName: attempt.selectedAgentName,
      selectionSource: attempt.selectionSource,
      mappingState: 'ready',
      existingPersonId: customerLink?.fubPersonId ?? null,
    } };
  }
  const loaded = await prepareApproval(context);
  if ('ok' in loaded) return loaded;
  const preview = publicPreview(loaded);
  let attemptStatus: MockFubAttemptStatus | null = attempt?.status ?? null;
  if (attempt?._id && attemptStatus === 'running') {
    const now = new Date();
    const reconciled =
      await createMongooseMockFubAttemptRepository(liveFubEnabled()).markStaleRunningAmbiguous(
        String(attempt._id),
        new Date(now.getTime() - 60_000),
        now,
      );
    attemptStatus = reconciled?.status ?? attemptStatus;
  }
  preview.attemptStatus = attemptStatus;
  if ((attemptStatus === 'partial_failure' || attemptStatus === 'pending') && attempt?.approvalKey &&
      loaded.mappingState === 'ready' && !matchesApproval(loaded, attempt.approvalKey, attempt.personId)) {
    return serviceError(409, 'approval_changed', 'The customer, agent or designation changed during this send. Review the FUB record before continuing.');
  }
  if (attempt?.approvalKey) preview.approvalKey = attempt.approvalKey;
  return { ok: true, preview };
}

type FixtureFailureScenario = {
  operation: 'resolve_customer' | 'assign_agent' | 'populate_fields' | 'add_note';
  mode: 'definitive_once' | 'ambiguous_before_once' | 'ambiguous_after_once';
};

const consumedFixtureFailures = new Set<string>();

function fixtureBehavior(referralId: string): MockFubBehavior | undefined {
  const raw = process.env.FUB_MOCK_SCENARIOS;
  if (!raw) return undefined;
  let scenarios: Record<string, FixtureFailureScenario>;
  try {
    scenarios = JSON.parse(raw) as Record<string, FixtureFailureScenario>;
  } catch {
    return undefined;
  }
  const scenario = scenarios[referralId];
  if (!scenario) return undefined;
  const key = `${process.env.FUB_FIXTURE_RUN_ID}:${referralId}:${scenario.operation}:${scenario.mode}`;
  return ({ operation, phase }) => {
    if (consumedFixtureFailures.has(key) || operation !== scenario.operation) return;
    const shouldThrow =
      (scenario.mode === 'definitive_once' && phase === 'before') ||
      (scenario.mode === 'ambiguous_before_once' && phase === 'before') ||
      (scenario.mode === 'ambiguous_after_once' && phase === 'after');
    if (!shouldThrow) return;
    consumedFixtureFailures.add(key);
    if (scenario.mode === 'definitive_once') {
      throw new MockFubOperationError(
        'definitive',
        'fixture_partial_failure',
        'The fixture rejected this operation before applying it.',
      );
    }
    throw new MockFubOperationError(
      'ambiguous',
      'fixture_timeout',
      'The fixture timed out without a safe resend decision.',
    );
  };
}

export async function approveMockFubSend(input: {
  referralId: string;
  actorId: string;
  approvalKey: string;
  expectedAgentId?: string;
}): Promise<MockFubApprovalServiceResult> {
  const context = await loadHandoffContext(input.referralId, input.actorId);
  if ('ok' in context) return context;
  const loaded = await prepareApproval(context);
  if ('ok' in loaded) return loaded;
  if (input.expectedAgentId !== undefined && input.expectedAgentId !== loaded.selectedAgentId) {
    return serviceError(409, 'approval_changed', 'The assigned agent changed. Review the handoff on the referral.');
  }
  if (input.expectedAgentId !== undefined && loaded.status !== 'Paired') {
    return serviceError(
      409,
      'not_paired',
      'The referral is no longer Paired. Use Push to FUB on the referral to send it manually.',
    );
  }
  if (loaded.mappingState === 'ambiguous') {
    return serviceError(
      409,
      'mapping_ambiguous',
      `The Follow Up Boss account for ${loaded.fubAssigneeName} is ambiguous and must be corrected.`,
    );
  }
  if (loaded.mappingState === 'missing' || loaded.fubUserId === null) {
    return serviceError(
      409,
      'mapping_missing',
      `A verified Follow Up Boss account for ${loaded.fubAssigneeName} is required.`,
    );
  }
  const live = liveFubEnabled();
  const fixtureRunId = live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID as string;
  const existingAttempt = context.attempt;
  if (!matchesApproval(loaded, input.approvalKey, existingAttempt?.personId) ||
      (existingAttempt && (existingAttempt.approvalKey !== input.approvalKey ||
        String(existingAttempt.selectedAgentId) !== loaded.selectedAgentId ||
        existingAttempt.fubUserId !== loaded.fubUserId))) {
    return serviceError(
      409,
      'approval_changed',
      'The customer, assigned agent or designation changed. Review the referral before sending.',
    );
  }

  const note = buildFubIntakeSummary({
    referralId: loaded.referralId,
    customerName: loaded.customer.name,
    selectedAgentName: loaded.selectedAgentName,
    selectionSource: loaded.selectionSource,
    fields: loaded.intakeFields,
  });
  const repository = createMongooseMockFubAttemptRepository(live);
  const baseClient = live ? createLiveFubClient(loaded.fubUserId) : createMockFubClient({
    fixtureRunId,
    repository: createMongooseMockFubPersonRepository(),
    behavior: fixtureBehavior(loaded.referralId),
  });
  // A reengagement updates only explicit contact fields and its dedicated note.
  let intakePromise: ReturnType<typeof readIntakeForHandoff> | undefined;
  let summaryPromise: ReturnType<typeof summarizeFubReferralNotes> | undefined;
  const originalIntake = () => {
    if (!live || !loaded.inboundMessageId) return null;
    intakePromise ??= readIntakeForHandoff(loaded.inboundMessageId).catch(() => {
      throw new MockFubOperationError('definitive', 'intake_unavailable', 'The original intake email could not be retrieved. Retry after it is available.', 503);
    });
    return intakePromise;
  };
  const client = {
    ...baseClient,
    populateFields: async (operation: Parameters<typeof baseClient.populateFields>[0]) => {
      const intake = Object.keys(operation.fields).length ? await originalIntake() : null;
      const mcTag = intake ? extractFubMcTag(intake.fields) : null;
      return baseClient.populateFields({
        ...operation,
        fields: intake ? { ...intake.fields, ...operation.fields } : operation.fields,
        ...(mcTag ? { tags: Array.from(new Set([...(operation.tags ?? []), mcTag])) } : {}),
      });
    },
    async startAuditPlaybook(operation: { personId: number; operationKey: string }) {
      // Sending notes can take several seconds. Recheck the routed side before
      // enrolling, including when resuming a previously failed automation step.
      const current = await Referral.findById(loaded.referralId)
        .select('clientType status buyStatus assignedAgent buySideAgent sellSideAgent deletedAt')
        .populate('assignedAgent buySideAgent sellSideAgent', 'ahaDesignation')
        .lean<Record<string, unknown> | null>();
      if (!current || current.deletedAt || populatedId(routingAgent(current)) !== loaded.selectedAgentId ||
          fubReferralRoute(current) !== 'AHA' || !shouldStartFubAudit('AHA', handoffStage(current))) {
        return { skipped: true as const, reason: 'no_longer_eligible' };
      }
      if (live) return ensureFubAuditPlaybook({
        personId: operation.personId, referralId: loaded.referralId, actorId: input.actorId,
      });
      if (!baseClient.startAuditPlaybook) throw new Error('Fixture automation is unavailable.');
      return baseClient.startAuditPlaybook(operation);
    },
    addNote: async (operation: Parameters<typeof baseClient.addNote>[0]) => {
      if (live && operation.note.key === loaded.referralNotesSummary.key) {
        const clientName = [loaded.intakeFields.firstName, loaded.intakeFields.lastName]
          .filter(Boolean).join(' ').trim() || null;
        summaryPromise ??= summarizeFubReferralNotes(loaded.referralNotesSummary, clientName);
        return baseClient.addNote({ ...operation, note: await summaryPromise });
      }
      const intake = operation.note.key === note.key ? await originalIntake() : null;
      return baseClient.addNote({ ...operation, note: intake ? { ...operation.note, label: 'Original Referrio intake email', body: intake.note } : operation.note });
    },
  };
  let result: MockFubApprovalResult;
  try {
    result = await runMockFubApproval(
      {
        fixtureRunId,
        referralId: loaded.referralId,
        approvalKey: input.approvalKey,
        actorId: input.actorId,
        customer: { ...loaded.customer, firstName: loaded.customer.firstName || loaded.intakeFields.firstName || '', lastName: loaded.customer.lastName || loaded.intakeFields.lastName || '' },
        selectedAgentId: loaded.selectedAgentId,
        selectedAgentName: loaded.selectedAgentName,
        selectionSource: loaded.selectionSource,
        fubUserId: loaded.fubUserId,
        tags: loaded.tags,
        startAuditPlaybook: loaded.startAuditPlaybook,
        existingPersonId: loaded.existingPersonId,
        intakeFields: loaded.intakeFields,
        customFields: loaded.customFields,
        leadSource: loaded.leadSource,
        assignedLenderId: AFC_FUB_LENDER_ID,
        mortgageConsultantNote: loaded.mortgageConsultantNote,
        referralNotesSummary: loaded.referralNotesSummary,
        allowReengagement: loaded.allowReengagement,
        reengagementNote: loaded.reengagementNote,
        note,
      },
      { repository, client },
    );
  } catch (error) {
    if (error instanceof MockFubApprovalContextMismatchError) {
      return serviceError(
        409,
        'approval_changed',
        'The selected agent or FUB mapping changed. Review it again before sending.',
      );
    }
    throw error;
  }

  if (!loaded.existingPersonId && !loaded.linkRemoved && result.personId) {
    try {
      await IntelligenceLink.create({
        organization: 'AHA',
        fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
        referralId: new Types.ObjectId(loaded.referralId),
        participantKey: 'borrower',
        fubPersonId: result.personId,
        audit: [
          {
            actorId: new Types.ObjectId(input.actorId),
            at: new Date(),
            action: 'link',
            previousPersonId: null,
            nextPersonId: result.personId,
          },
        ],
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      // A verified link won the race. Preserve it rather than correcting it.
    }
  }

  return { ok: true, result };
}

/** The staff member's Paired action authorizes the normal handoff. The journal makes retries safe. */
export async function sendOnPair(referralId: string, session: Session, expectedAgentId: string): Promise<PairedHandoff | null> {
  if (!liveFubEnabled()) {
    return process.env.VERCEL_ENV === 'production'
      ? { sent: false, message: 'Paired saved. Follow Up Boss is unavailable. Retry from the referral.' }
      : null;
  }
  try {
    const viewer = await authorizeFubViewer({
      session, organization: 'AHA', accountId: VERIFIED_FUB_ACCOUNT_ID, canViewReferral: true,
    });
    if (!viewer.access.ok || viewer.role !== 'admin' || !viewer.userId) {
      return { sent: false, message: 'Paired saved. An administrator with Follow Up Boss access can send this referral.' };
    }
    const input = { referralId, actorId: viewer.userId };
    const preview = await readMockFubApprovalPreview(input);
    if (!preview.ok) return { sent: false, message: 'Paired saved. ' + preview.message };
    if (preview.preview.attemptStatus === 'success') {
      return { sent: true, message: 'Paired saved. This referral was already sent to Follow Up Boss.' };
    }
    if (preview.preview.mappingState !== 'ready') {
      return { sent: false, message: `Paired saved. Confirm the Follow Up Boss account for ${preview.preview.fubAssigneeName ?? preview.preview.selectedAgentName}, then retry the send.` };
    }
    const send = await approveMockFubSend({ ...input, expectedAgentId, approvalKey: preview.preview.approvalKey });
    if (!send.ok) return { sent: false, message: 'Paired saved. ' + send.message };
    const { status, steps } = send.result;
    if (status === 'success') return { sent: true, message: steps.some(step => step.name === 'assign_agent' && step.result?.assignmentPreserved === true)
      ? 'Reengagement note added in Follow Up Boss. The current agent was kept.'
      : 'Paired and sent to Follow Up Boss.' };
    const failed = steps.find(step => step.errorMessage);
    return { sent: false, message: 'Paired saved. ' + (failed?.errorMessage ?? 'Check the Follow Up Boss handoff on the referral.') };
  } catch (error) {
    console.error('Unable to confirm the Paired handoff', { referralId, error: error instanceof Error ? error.name : 'unknown' });
    return { sent: false, message: 'Paired saved. Check the Follow Up Boss handoff on the referral.' };
  }
}
