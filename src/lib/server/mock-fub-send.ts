import { referralWorkflowRoute, routingAgent } from '@/lib/referral-routing';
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
  AHA_OOS_FUB_TAG,
  AFC_LEAD_FUB_TAG,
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
    | 'not_aha'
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

async function loadApproval(
  referralId: string,
  actorId: string,
): Promise<LoadedApproval | MockFubServiceError> {
  if (!liveFubEnabled() && !canUseMockFubFixture()) {
    return serviceError(
      503,
      'fixture_unavailable',
      'Mock FUB sending is available only in the isolated fixture.',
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

  const referral = await Referral.findById(referralId)
    .select(
      'borrower inboundEmail endorser clientType preApprovalAmountCents estPurchasePriceCents propertyAddress propertyCity propertyState propertyPostalCode initialNotes notes timeline lender source loanFileNumber lookingInZip lookingInZips borrowerCurrentAddress loanType stageOnTransfer org origin ahaBucket assignedAgent buySideAgent sellSideAgent agentSelectionSource status buyStatus sellStatus deletedAt',
    )
    .populate('lender', 'name email phone')
    .populate('assignedAgent buySideAgent sellSideAgent', 'name email phone ahaDesignation')
    .lean<Record<string, any> | null>();
  if (!referral || referral.deletedAt) {
    return serviceError(404, 'not_found', 'Referral not found.');
  }
  const route = referralWorkflowRoute(referral);
  if (!route) {
    return serviceError(400, 'not_aha', 'This referral has no AHA handoff.');
  }
  const selectedAgent = routingAgent(referral);
  const selectedAgentId = populatedId(selectedAgent);
  if (!selectedAgentId) {
    return serviceError(409, 'agent_missing', 'Select an agent before sending to FUB.');
  }

  const links = route === 'AHA_OOS' ? [] : await IntelligenceAgentLink.find({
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
  const mapping = route === 'AHA_OOS'
    ? resolveOosFubMapping(liveFubEnabled() ? await getFubAgentChoices() : [])
    : resolveVerifiedAgentMapping(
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

  const customerLink = await IntelligenceLink.findOne({
    organization: 'AHA',
    fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
    referralId: new Types.ObjectId(referralId),
    participantKey: 'borrower',
  })
    .select('fubPersonId')
    .lean<{ fubPersonId?: number | null } | null>();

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
    fubAssigneeName: route === 'AHA_OOS' ? AHA_OOS_FUB_ASSIGNEE : populatedName(selectedAgent),
    tags: route === 'AHA_OOS' ? [AHA_OOS_FUB_TAG, AFC_LEAD_FUB_TAG] : [AFC_LEAD_FUB_TAG],
    startAuditPlaybook: route === 'AHA',
    leadSource: route === 'AHA' && selectedAgent && typeof selectedAgent === 'object'
      && 'ahaDesignation' in selectedAgent && selectedAgent.ahaDesignation === 'AHA' ? 'AFC' : undefined,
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
    status: String(referral.clientType === 'Both' ? referral.buyStatus ?? referral.status : referral.status),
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

export async function readMockFubApprovalPreview(input: {
  referralId: string;
  actorId: string;
}): Promise<MockFubPreviewResult> {
  const loaded = await loadApproval(input.referralId, input.actorId);
  if ('ok' in loaded) return loaded;
  const preview = publicPreview(loaded);
  const attempt = await (liveFubEnabled() ? FubSendAttempt : MockFubSendAttempt).findOne({
    fixtureRunId: liveFubEnabled() ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID,
    referralId: new Types.ObjectId(input.referralId),
  })
    .select('status approvalKey')
    .lean<{
      _id?: unknown;
      status?: MockFubAttemptStatus;
      approvalKey?: string;
    } | null>();
  let attemptStatus = attempt?.status ?? null;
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
  const loaded = await loadApproval(input.referralId, input.actorId);
  if ('ok' in loaded) return loaded;
  if (input.expectedAgentId !== undefined && input.expectedAgentId !== loaded.selectedAgentId) {
    return serviceError(409, 'approval_changed', 'The assigned agent changed. Review the handoff on the referral.');
  }
  if (loaded.status !== 'Paired') {
    return serviceError(
      409,
      'not_paired',
      'Move the referral to Paired before approving the FUB send.',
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
  const existingAttempt = await (live ? FubSendAttempt : MockFubSendAttempt).findOne({
    fixtureRunId,
    referralId: new Types.ObjectId(input.referralId),
  })
    .select('approvalKey selectedAgentId fubUserId personId')
    .lean<{
      approvalKey?: string;
      selectedAgentId?: unknown;
      personId?: number;
      fubUserId?: number;
    } | null>();
  if (existingAttempt?.personId && loaded.existingPersonId && existingAttempt.personId !== loaded.existingPersonId) {
    return serviceError(409, 'approval_changed', 'The linked customer changed during the handoff. Check the two records before continuing.');
  }
  const matchesExistingAttempt =
    existingAttempt?.approvalKey === input.approvalKey &&
    String(existingAttempt.selectedAgentId) === loaded.selectedAgentId &&
    existingAttempt.fubUserId === loaded.fubUserId;
  if (
    existingAttempt
      ? !matchesExistingAttempt
      : input.approvalKey !== approvalFingerprint(loaded)
  ) {
    return serviceError(
      409,
      'approval_changed',
      'The customer or selected-agent details changed. Review them again before sending.',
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
    startAuditPlaybook: live
      ? (operation: { personId: number; operationKey: string }) => ensureFubAuditPlaybook({
        personId: operation.personId,
        referralId: loaded.referralId,
        actorId: input.actorId,
      })
      : baseClient.startAuditPlaybook,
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

  if (!loaded.existingPersonId && result.personId) {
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
