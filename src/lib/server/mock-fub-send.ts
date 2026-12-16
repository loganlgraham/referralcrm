import { fubReferralRoute, routingAgent, type FubReferralRoute } from '@/lib/referral-routing';
import { createLiveFubClient, getFubAgentChoices, liveFubEnabled, readIntakeForHandoff } from '@/lib/server/live-fub-handoff';
import { createHash } from 'node:crypto';
import { resolveMortgageConsultant } from '@/lib/server/fub-mortgage-consultants';
import { buildFubContactCustomFields, type FubContactCustomFields } from '@/lib/fub/contact-custom-fields';
import type { MockFubNoteInput } from '@/lib/fub/fub-send-policy';
import { applyContactUpdate, consultantNote, handoffStage, OOS_TO_AHA_REVIEW, planContactUpdate, type SendReceipt } from '@/lib/server/fub-contact-update';
import { EMPTY_NOTES, buildReferralNotesSummary, summarizeFubReferralNotes } from '@/lib/server/fub-referral-notes';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { extractFubMcTag, extractLegacyFubMcTag } from '@/lib/fub/mc-tag';
import { isNoteVisibleTo, type ReferralNoteLike } from '@/lib/referral-activity';

import { Types } from 'mongoose';
import type { Session } from 'next-auth';
import { authorizeFubViewer } from '@/lib/server/intelligence-viewer';
import { readAhaAutoAssignOwner } from '@/lib/server/aha-auto-assign-settings';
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
  KRISTEN_FUB_BROKER_ID,
  LOGAN_FUB_BROKER_ID,
  resolveOosFubMapping,
  resolveVerifiedAgentMapping,
} from '@/lib/fub/fub-send-policy';
import {
  MockFubApprovalContextMismatchError,
  MockFubOperationError,
  runMockFubApproval,
  type MockFubApprovalResult,
  type MockFubClient,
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
  preserveStage?: boolean;
  intakeInProgress?: boolean;
  needsDesignation?: boolean;
  designation?: FubReferralRoute;
  updates?: string[];
  waitingFor?: string[];
  review?: string;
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
  route: FubReferralRoute;
  earlyRoute?: FubReferralRoute;
  selectedAgentId: string | null;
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
  hideIntakeEmail: boolean;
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

// The original text in initialNotes can outlive edits, hiding or deletion.
// Only copy note text from a current, agent-visible entry.
function intakeNoteForAgent(referral: {
  initialNotes?: string;
  inboundEmail?: { messageId?: string };
  notes?: Array<ReferralNoteLike & { authorRole?: string }>;
}) {
  const note = referral.inboundEmail?.messageId
    ? referral.notes?.find(entry => entry.authorRole === 'system' && entry.authorName === 'Inbound Email Import')
    : referral.notes?.find(entry => entry.content?.trim() === referral.initialNotes?.trim());
  const hidden = !!note && !isNoteVisibleTo(note, 'agent');
  return { content: hidden ? undefined : note?.content, hidden };
}

type HandoffContext = {
  referralId: string;
  referral: Record<string, any>;
  customerLink: { fubPersonId?: number | null } | null;
  attempt: SendReceipt | null;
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

  return readHandoffData(referralId, liveFubEnabled());
}

async function readHandoffData(referralId: string, live: boolean): Promise<HandoffContext | MockFubServiceError> {
  const id = new Types.ObjectId(referralId);
  const [referral, customerLink, attempt] = await Promise.all([
    Referral.findById(referralId)
      .select(
        'borrower inboundEmail endorser clientType preApprovalAmountCents estPurchasePriceCents propertyAddress propertyCity propertyState propertyPostalCode initialNotes notes timeline lender source loanFileNumber lookingInZip lookingInZips borrowerCurrentAddress loanType stageOnTransfer org origin ahaBucket assignedAgent buySideAgent sellSideAgent agentSelectionSource status buyStatus sellStatus deletedAt',
      )
      .populate('lender', 'name email phone')
      .populate('assignedAgent buySideAgent sellSideAgent', 'name email phone ahaDesignation active')
      .lean<Record<string, any> | null>(),
    IntelligenceLink.findOne({
      organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID, referralId: id, participantKey: 'borrower',
    }).select('fubPersonId').lean<HandoffContext['customerLink']>(),
    (live ? FubSendAttempt : MockFubSendAttempt).findOne({
      fixtureRunId: live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID,
      referralId: id,
    }).select('status approvalKey selectedAgentId selectedAgentName selectionSource fubUserId personId steps route earlyRoute contactUpdate consultantId initiatedBy intakeFinishedAt completedAt')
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
    // The fixture has its own isolated users and no live directory access.
    if (!canUseMockFubFixture()) return null;
    return resolveOosFubMapping([{ id: KRISTEN_FUB_BROKER_ID, name: AHA_OOS_FUB_ASSIGNEE }]);
  }

  return resolveVerifiedAgentMapping(await readAhaAgentMappings(), selectedAgentId);
}

/** Read the whole account so an ID claimed by a second agent is never treated as verified. */
export async function readAhaAgentMappings() {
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
  return links.map((link) => {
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
  });
}

function designationPreview({ referralId, referral, customerLink }: HandoffContext): MockFubApprovalPreview {
  const { name, phone, email } = referral.borrower ?? {};
  const existingPersonId = customerLink?.fubPersonId ?? null;
  return {
    customerName: String(name ?? 'Customer'), selectedAgentName: '', selectionSource: 'manual',
    mappingState: 'ready', existingPersonId, needsDesignation: true, attemptStatus: null,
    ...(!existingPersonId && !phone?.trim() && !email?.trim()
      ? { review: 'Add a customer email or phone number before pushing to FUB.' } : {}),
    approvalKey: createHash('sha256').update(JSON.stringify([referralId, name, phone, email, existingPersonId, !!customerLink])).digest('hex'),
  };
}

async function prepareApproval(
  { referralId, referral, customerLink, attempt }: HandoffContext,
  designation?: FubReferralRoute,
): Promise<LoadedApproval | MockFubServiceError> {
  const currentAgent = routingAgent(referral);
  const earlyRoute = attempt?.earlyRoute ?? designation;
  const assignedRoute = fubReferralRoute(referral);
  if (earlyRoute === 'AHA_OOS' && assignedRoute === 'AHA') {
    return serviceError(409, 'approval_changed', OOS_TO_AHA_REVIEW);
  }
  const compatible = assignedRoute === earlyRoute || (earlyRoute === 'AHA_OOS' && assignedRoute === 'AGIT');
  if ((designation && (currentAgent || attempt)) || (earlyRoute && currentAgent && !compatible)) {
    return serviceError(409, 'approval_changed', 'The assignment changed. Review the referral before sending.');
  }
  // An interrupted early send must finish under its original designation and owner.
  const selectedAgent = earlyRoute ? null : currentAgent;
  const selectedAgentId = populatedId(selectedAgent);
  const route = earlyRoute ?? fubReferralRoute(referral);
  if (!route || (!earlyRoute && !selectedAgentId)) {
    return serviceError(409, 'designation_missing', 'Choose an agent designation before pushing to FUB.');
  }
  const useCoordinator = route !== 'AHA';
  // The signed receiver checks the broker's ID, name, role, account and active status before writing.
  const mapping = earlyRoute
    ? { state: 'ready' as const, fubUserId: useCoordinator ? KRISTEN_FUB_BROKER_ID : LOGAN_FUB_BROKER_ID }
    : await resolveDestination(useCoordinator, selectedAgentId!);
  if (!mapping) {
    return serviceError(503, 'directory_unavailable', 'Could not check the Follow Up Boss agent directory. Try again.');
  }
  if (customerLink?.fubPersonId != null &&
      (!Number.isSafeInteger(customerLink.fubPersonId) || customerLink.fubPersonId <= 0)) {
    return serviceError(409, 'approval_changed', 'Check the linked FUB customer ID before sending.');
  }

  const borrower = referral.borrower ?? {};
  if (earlyRoute && !customerLink?.fubPersonId && !borrower.email?.trim() && !borrower.phone?.trim()) {
    return serviceError(400, 'approval_changed', 'Add a customer email or phone number before pushing to FUB.');
  }
  const intakeNote = intakeNoteForAgent(referral);
  return {
    route,
    earlyRoute,
    referralId,
    customer: {
      firstName: String(borrower.firstName ?? ''),
      lastName: String(borrower.lastName ?? ''),
      name: String(borrower.name ?? 'Customer'),
      email: String(borrower.email ?? ''),
      phone: String(borrower.phone ?? ''),
    },
    selectedAgentId,
    selectedAgentName: earlyRoute ? '' : populatedName(selectedAgent),
    fubAssigneeName: useCoordinator ? AHA_OOS_FUB_ASSIGNEE : earlyRoute ? 'Logan Graham' : populatedName(selectedAgent),
    tags: fubAssignmentTags(route),
    startAuditPlaybook: !earlyRoute && shouldStartFubAudit(route, handoffStage(referral)),
    leadSource: route === 'AHA' ? 'AFC' : undefined,
    mortgageConsultantNote: consultantNote(referralId, referral, false),
    referralNotesSummary: buildReferralNotesSummary(referralId, referral.notes),
    allowReengagement: route === 'AHA',
    reengagementNote: consultantNote(referralId, referral, true),
    selectionSource: (earlyRoute || referral.agentSelectionSource === 'manual') ? 'manual' : 'auto',
    fubUserId: mapping.state === 'ready' ? mapping.fubUserId : null,
    mappingState: mapping.state,
    existingPersonId:
      typeof customerLink?.fubPersonId === 'number' ? customerLink.fubPersonId : null,
    linkRemoved: customerLink != null && customerLink.fubPersonId == null,
    status: handoffStage(referral),
    inboundMessageId: referral.inboundEmail?.messageId,
    hideIntakeEmail: intakeNote.hidden,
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
        clientType: referral.clientType, timeline: referral.timeline, initialNotes: intakeNote.content,
        mortgageConsultant: referral.lender?.name, agent: earlyRoute ? null : populatedName(selectedAgent),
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
    designation: loaded.route,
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
  // The send journal may finish just before its customer link is written.
  const recentlyCompleted = attempt?.completedAt && Date.now() - new Date(attempt.completedAt).getTime() < 60_000;
  const intakeInProgress = attempt?.initiatedBy === 'inbound_email' && attempt.earlyRoute === 'AHA_OOS' && !attempt.intakeFinishedAt &&
    (attempt.status === 'running' || attempt.status === 'pending' || (recentlyCompleted && attempt.status === 'success' && !customerLink));
  if (intakeInProgress && attempt?.status === 'success' && fubReferralRoute(referral) !== 'AHA') {
    return { ok: true, preview: {
      ...designationPreview(context), needsDesignation: false, intakeInProgress: true,
      approvalKey: attempt.approvalKey, attemptStatus: 'running', designation: 'AHA_OOS',
    } };
  }
  // A completed send is a receipt, even if the agent has since been removed
  // or the FUB directory is down. The customer link can be corrected separately.
  if (attempt?.status === 'success') {
    const { preview } = await planContactUpdate(attempt, context.referralId, referral, customerLink?.fubPersonId, id => resolveDestination(false, id));
    return { ok: true, preview: {
      ...preview,
      preserveStage: attempt.steps?.some(step => step.name === 'assign_agent' && step.result?.assignmentPreserved === true),
      customerName: String(referral.borrower?.name ?? 'Customer'),
      selectedAgentName: attempt.selectedAgentName,
      selectionSource: attempt.selectionSource,
      mappingState: 'ready',
      existingPersonId: customerLink?.fubPersonId ?? null,
    } };
  }
  if (attempt?.earlyRoute === 'AHA_OOS' && fubReferralRoute(referral) === 'AHA') {
    return { ok: true, preview: {
      ...designationPreview(context), needsDesignation: false, attemptStatus: attempt.status,
      approvalKey: attempt.approvalKey, designation: 'AHA_OOS', review: OOS_TO_AHA_REVIEW,
    } };
  }
  if (!attempt && !routingAgent(referral)) return { ok: true, preview: designationPreview(context) };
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
  if (intakeInProgress && attemptStatus !== 'ambiguous') preview.intakeInProgress = true;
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

function auditStarter(
  baseClient: MockFubClient, live: boolean, referralId: string, actorId: string,
  selectedAgentId: string | null, activityRole?: 'system' | 'admin',
) {
  return async (operation: { personId: number; operationKey: string }) => {
    // Sending notes can take several seconds. Recheck the routed side before
    // enrolling, including when resuming a previously failed automation step.
    const current = await Referral.findById(referralId)
      .select('clientType status buyStatus assignedAgent buySideAgent sellSideAgent deletedAt')
      .populate('assignedAgent buySideAgent sellSideAgent', 'ahaDesignation')
      .lean<Record<string, unknown> | null>();
    if (!current || current.deletedAt || populatedId(routingAgent(current)) !== selectedAgentId ||
        fubReferralRoute(current) !== 'AHA' || !shouldStartFubAudit('AHA', handoffStage(current))) {
      return { skipped: true as const, reason: 'no_longer_eligible' };
    }
    if (live) return ensureFubAuditPlaybook({
      personId: operation.personId, referralId, actorId, activityRole,
    });
    if (!baseClient.startAuditPlaybook) throw new Error('Fixture automation is unavailable.');
    return baseClient.startAuditPlaybook(operation);
  };
}

function handoffClient(live: boolean, fubUserId: number, referralId: string) {
  return live ? createLiveFubClient(fubUserId) : createMockFubClient({
    fixtureRunId: process.env.FUB_FIXTURE_RUN_ID as string,
    repository: createMongooseMockFubPersonRepository(),
    behavior: fixtureBehavior(referralId),
  });
}

export async function approveMockFubSend(input: {
  referralId: string;
  actorId: string;
  approvalKey: string;
  expectedAgentId?: string;
  designation?: FubReferralRoute;
}): Promise<MockFubApprovalServiceResult> {
  const context = await loadHandoffContext(input.referralId, input.actorId);
  if ('ok' in context) return context;
  const { referral, attempt, customerLink } = context;
  const live = liveFubEnabled();
  const currentAgentId = populatedId(routingAgent(referral));
  if (input.expectedAgentId !== undefined && input.expectedAgentId !== (currentAgentId ?? '')) {
    return serviceError(409, 'approval_changed', 'The assigned agent changed. Review the handoff on the referral.');
  }
  if (input.expectedAgentId !== undefined && handoffStage(referral) !== 'Paired') {
    return serviceError(409, 'not_paired', 'The referral is no longer Paired. Use Push to FUB on the referral to send it manually.');
  }
  if (attempt?.status === 'success') {
    const { plan, preview } = await planContactUpdate(attempt, input.referralId, referral, customerLink?.fubPersonId, id => resolveDestination(false, id));
    if (!plan || input.designation || preview.approvalKey !== input.approvalKey) {
      return serviceError(409, 'approval_changed', preview.review ?? 'Review the latest FUB details before updating.');
    }
    const client = handoffClient(live, plan.expectedOwnerId, input.referralId);
    const result = await applyContactUpdate({
      live, receipt: attempt, plan, actorId: input.actorId, approvalKey: input.approvalKey,
      client: { ...client, startAuditPlaybook: auditStarter(client, live, input.referralId, input.actorId, currentAgentId) },
      async linkMatches() {
        const link = await IntelligenceLink.findOne({
          organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID, participantKey: 'borrower',
          referralId: new Types.ObjectId(input.referralId),
        }).select('fubPersonId').lean<HandoffContext['customerLink']>();
        return link?.fubPersonId === plan.personId;
      },
    });
    return { ok: true, result };
  }
  if (input.designation && (input.expectedAgentId !== undefined || input.approvalKey !== designationPreview(context).approvalKey)) {
    return serviceError(409, 'approval_changed', 'The referral changed. Review it before sending.');
  }
  const loaded = await prepareApproval(context, input.designation);
  if ('ok' in loaded) return loaded;
  const approvalKey = input.designation ? approvalFingerprint(loaded) : input.approvalKey;
  const send = await sendInitialHandoff(context, loaded, approvalKey, input.actorId);
  if (send.ok && send.result.status === 'success' && attempt?.earlyRoute === 'AHA_OOS' && currentAgentId) {
    // A manual retry can finish an interruption after the agent was assigned.
    return (await addAgentAfterIntake(input)) ?? send;
  }
  return send;
}

async function addAgentAfterIntake(input: { referralId: string; actorId: string; expectedAgentId?: string }) {
  const next = await readMockFubApprovalPreview(input);
  if (!next.ok) return next;
  if (next.preview.review) return serviceError(409, 'approval_changed', next.preview.review);
  if (next.preview.attemptStatus !== 'success' || !next.preview.updates?.length) return null;
  return approveMockFubSend({ ...input, approvalKey: next.preview.approvalKey });
}

/** Internal entry point for the verified email webhook. Never impersonate an admin. */
export async function sendNewOosIntakeToFub(input: { referralId: string; messageId: string }): Promise<void> {
  const live = liveFubEnabled();
  if ((!live && !canUseMockFubFixture()) || !Types.ObjectId.isValid(input.referralId) || !input.messageId) return;
  const context = await readHandoffData(input.referralId, live);
  if ('ok' in context || context.attempt || context.customerLink) return;

  const { referral } = context;
  if (referral.org !== 'AHA' || referral.origin === 'agent' || referral.inboundEmail?.channel !== 'AHA_OOS' ||
      referral.inboundEmail.messageId !== input.messageId || handoffStage(referral) !== 'New Lead' || routingAgent(referral)) return;
  const loaded = await prepareApproval(context, 'AHA_OOS');
  if ('ok' in loaded) return; // Missing contact information can be corrected on the referral.

  let send = await sendInitialHandoff(context, loaded, approvalFingerprint(loaded), null);
  if (send.ok && ['success', 'partial_failure', 'ambiguous'].includes(send.result.status)) {
    // Atomically close the window for Paired requests. A later Paired action
    // sees the saved link and runs the normal update instead.
    const prior = await (live ? FubSendAttempt : MockFubSendAttempt).findOneAndUpdate({
      referralId: new Types.ObjectId(input.referralId), fixtureRunId: live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID,
      initiatedBy: 'inbound_email', status: send.result.status, intakeFinishedAt: null,
    }, { $set: { intakeFinishedAt: new Date() }, $unset: { pairedRequest: 1 } }, { new: false })
      .select('pairedRequest').lean<{ pairedRequest?: { actorId: Types.ObjectId; agentId: Types.ObjectId } } | null>();
    if (send.result.status === 'success' && prior?.pairedRequest) {
      send = (await addAgentAfterIntake({
        referralId: input.referralId, actorId: String(prior.pairedRequest.actorId),
        expectedAgentId: String(prior.pairedRequest.agentId),
      })) ?? send;
    }
  }
  if (!send.ok || send.result.status !== 'success') {
    console.warn('Automatic OOS handoff needs attention.', {
      referralId: input.referralId, status: send.ok ? send.result.status : send.code,
    });
  }
}

/** The owner's switch authorizes one initial send, never a retry, transfer or designation change. */
export async function sendAutoAssignedAha(input: {
  referralId: string;
  ownerId: string;
  messageId: string;
  agentId: string;
  fubUserId: number;
}): Promise<MockFubApprovalServiceResult> {
  const changed = () => serviceError(409, 'approval_changed', 'Review the automatic assignment and Follow Up Boss account on the referral.');
  if (!liveFubEnabled()) return changed();
  const context = await loadHandoffContext(input.referralId, input.ownerId);
  if ('ok' in context) return context;
  const { referral, attempt, customerLink } = context;
  const email = referral.inboundEmail;
  const agent = routingAgent<{ active?: boolean }>(referral);
  if (attempt || customerLink || referral.origin !== 'admin' || referral.org !== 'AHA' ||
      referral.ahaBucket !== 'AHA' || email?.channel !== 'AHA' ||
      email.messageId !== input.messageId || referral.agentSelectionSource !== 'auto' ||
      handoffStage(referral) !== 'Paired' || fubReferralRoute(referral) !== 'AHA' ||
      populatedId(agent) !== input.agentId || agent?.active === false ||
      await readAhaAutoAssignOwner(email.receivedAt) !== input.ownerId) return changed();
  const loaded = await prepareApproval(context);
  if ('ok' in loaded) return loaded;
  if (loaded.fubUserId !== input.fubUserId) return changed();
  return sendInitialHandoff(context, loaded, approvalFingerprint(loaded), input.ownerId, 'system');
}

async function sendInitialHandoff(
  context: HandoffContext,
  loaded: LoadedApproval,
  approvalKey: string,
  actorId: string | null,
  activityRole?: 'system' | 'admin',
): Promise<MockFubApprovalServiceResult> {
  const { referral } = context;
  const live = liveFubEnabled();
  const automaticAha = activityRole === 'system' || (context.attempt?.initiatedBy === 'inbound_email' &&
    context.attempt.route === 'AHA' && !context.attempt.earlyRoute);
  const automaticOos = actorId === null || (!automaticAha && context.attempt?.initiatedBy === 'inbound_email');
  const automatic = automaticAha || automaticOos;
  if (automaticAha && (actorId === null || loaded.route !== 'AHA' || loaded.earlyRoute ||
      !loaded.selectedAgentId || !loaded.inboundMessageId)) {
    return serviceError(409, 'approval_changed', 'Review this AHA referral before sending.');
  }
  if (automaticOos && (loaded.earlyRoute !== 'AHA_OOS' || loaded.fubUserId !== KRISTEN_FUB_BROKER_ID ||
      loaded.selectedAgentId || loaded.startAuditPlaybook || !loaded.inboundMessageId)) {
    return serviceError(409, 'approval_changed', 'Review this OOS referral before sending.');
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
  const fixtureRunId = live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID as string;
  const existingAttempt = context.attempt;
  if (!matchesApproval(loaded, approvalKey, existingAttempt?.personId) ||
      (existingAttempt && (existingAttempt.approvalKey !== approvalKey ||
        (existingAttempt.selectedAgentId?.toString() ?? null) !== loaded.selectedAgentId ||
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
  const baseClient = handoffClient(live, loaded.fubUserId, loaded.referralId);
  // A reengagement updates only explicit contact fields and its dedicated note.
  let intakePromise: ReturnType<typeof readIntakeForHandoff> | undefined;
  let summaryPromise: ReturnType<typeof summarizeFubReferralNotes> | undefined;
  const originalIntake = () => {
    if (!loaded.inboundMessageId || (!live && !automatic)) return null;
    intakePromise ??= readIntakeForHandoff(
      loaded.inboundMessageId, loaded.referralId, automatic ? 'automatic' : 'manual',
    ).catch(() => {
      throw new MockFubOperationError('definitive', 'intake_unavailable', 'The original intake email could not be retrieved. Retry after it is available.', 503);
    });
    return intakePromise;
  };
  const client = {
    ...baseClient,
    async resolveCustomer(operation: Parameters<typeof baseClient.resolveCustomer>[0]) {
      // A new automatic send must prove that the saved email belongs to this referral
      // before the first external write. Later steps reuse the same archived copy.
      if (automatic) await originalIntake();
      return baseClient.resolveCustomer(operation);
    },
    populateFields: async (operation: Parameters<typeof baseClient.populateFields>[0]) => {
      if (!automaticOos && !Object.keys(operation.fields).length) return baseClient.populateFields(operation);
      const intake = await originalIntake();
      let mcTag = intake ? extractFubMcTag(intake.fields) : null;
      if (!intake && live && !automatic && loaded.inboundMessageId) {
        mcTag = extractLegacyFubMcTag(referral.initialNotes);
      }
      const populated = await baseClient.populateFields({
        ...operation,
        fields: intake && !loaded.hideIntakeEmail ? { ...intake.fields, ...operation.fields } : operation.fields,
        ...(mcTag ? { tags: Array.from(new Set([...(operation.tags ?? []), mcTag])) } : {}),
      });
      // Only the verified intake acronym may be restored on a later pairing.
      return mcTag ? { ...populated, mcTag } : populated;
    },
    startAuditPlaybook: actorId === null ? undefined : auditStarter(baseClient, live, loaded.referralId, actorId, loaded.selectedAgentId, activityRole),
    addNote: async (operation: Parameters<typeof baseClient.addNote>[0]) => {
      if (live && operation.note.key === loaded.referralNotesSummary.key) {
        const clientName = [loaded.intakeFields.firstName, loaded.intakeFields.lastName]
          .filter(Boolean).join(' ').trim() || null;
        summaryPromise ??= summarizeFubReferralNotes(loaded.referralNotesSummary, clientName);
        return baseClient.addNote({ ...operation, note: await summaryPromise });
      }
      const intake = !loaded.hideIntakeEmail && operation.note.key === note.key ? await originalIntake() : null;
      if (!intake?.note.trim()) return baseClient.addNote(operation);
      return baseClient.addNote({
        ...operation,
        note: { ...operation.note, label: 'Original Referrio intake email', body: intake.note },
      });
    },
  };
  let result: MockFubApprovalResult;
  try {
    result = await runMockFubApproval(
      {
        fixtureRunId,
        referralId: loaded.referralId,
        approvalKey,
        route: loaded.route,
        earlyRoute: loaded.earlyRoute,
        consultantId: referral.lender?._id?.toString(),
        actorId,
        ...(automatic ? { initiatedBy: 'inbound_email' as const } : {}),
        customer: { ...loaded.customer, firstName: loaded.customer.firstName || loaded.intakeFields.firstName || '', lastName: loaded.customer.lastName || loaded.intakeFields.lastName || '' },
        selectedAgentId: loaded.selectedAgentId,
        selectedAgentName: loaded.selectedAgentName,
        selectionSource: automatic ? 'auto' : loaded.selectionSource,
        fubUserId: loaded.fubUserId,
        tags: loaded.tags,
        startAuditPlaybook: loaded.startAuditPlaybook,
        existingPersonId: loaded.existingPersonId,
        intakeFields: loaded.intakeFields,
        customFields: loaded.customFields,
        leadSource: loaded.leadSource,
        assignedLenderId: AFC_FUB_LENDER_ID,
        mortgageConsultantNote: loaded.mortgageConsultantNote,
        referralNotesSummary: loaded.referralNotesSummary.body === EMPTY_NOTES ? undefined : loaded.referralNotesSummary,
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
            ...(actorId === null || activityRole === 'system'
              ? { actorId: null, initiatedBy: 'inbound_email' }
              : { actorId: new Types.ObjectId(actorId) }),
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

  // Reengagement intentionally leaves the existing agent's contact alone.
  if (live && result.status === 'success' && result.personId &&
      !result.steps.some(step => step.name === 'assign_agent' && step.result?.assignmentPreserved === true)) {
    await queueFubBuyerStage(loaded.referralId, result.personId);
  }

  return { ok: true, result };
}

/** The staff member's Paired action authorizes the normal handoff. The journal makes retries safe. */
export async function sendOnPair(referralId: string, session: Session, expectedAgentId: string): Promise<PairedHandoff | null> {
  const live = liveFubEnabled();
  if (!live && !canUseMockFubFixture()) {
    if (!expectedAgentId) return null;
    return process.env.VERCEL_ENV === 'production'
      ? { sent: false, message: 'Paired saved. Follow Up Boss is unavailable. Retry from the referral.' }
      : null;
  }
  try {
    const viewer = await authorizeFubViewer({
      session, organization: 'AHA', accountId: VERIFIED_FUB_ACCOUNT_ID, canViewReferral: true,
    });
    if (!viewer.access.ok || viewer.role !== 'admin' || !viewer.userId) {
      if (!expectedAgentId) return null;
      return { sent: false, message: 'Paired saved. An administrator with Follow Up Boss access can send this referral.' };
    }
    const input = { referralId, actorId: viewer.userId };
    let preview = await readMockFubApprovalPreview(input);
    if (preview.ok && preview.preview.intakeInProgress && expectedAgentId && !preview.preview.review) {
      const queued = await (live ? FubSendAttempt : MockFubSendAttempt).updateOne({
        referralId: new Types.ObjectId(referralId), fixtureRunId: live ? 'aha-production' : process.env.FUB_FIXTURE_RUN_ID,
        initiatedBy: 'inbound_email', earlyRoute: 'AHA_OOS', intakeFinishedAt: null,
        approvalKey: preview.preview.approvalKey, status: { $in: ['pending', 'running', 'success'] },
      }, { $set: { pairedRequest: { actorId: viewer.userId, agentId: expectedAgentId } } });
      if (queued.matchedCount) {
        return { sent: false, message: 'Paired saved. The agent update is queued behind the current FUB import.' };
      }
      preview = await readMockFubApprovalPreview(input);
    }
    if (!preview.ok) return { sent: false, message: 'Paired saved. ' + preview.message };
    if ((!live || !expectedAgentId) && !preview.preview.attemptStatus) return null;
    if (preview.preview.review) return { sent: false, message: 'Paired saved. ' + preview.preview.review };
    if (preview.preview.needsDesignation) return null;
    if (preview.preview.attemptStatus === 'ambiguous' || preview.preview.attemptStatus === 'running') {
      return { sent: false, message: 'Paired saved. Check the existing FUB send before continuing.' };
    }
    // An earlier push can finish before the buyer is paired. Reconcile its existing
    // link without repeating the intake or changing a note-only reengagement.
    const linkedBuyer = live && !preview.preview.preserveStage ? preview.preview.existingPersonId : null;
    if (preview.preview.attemptStatus === 'success' && !preview.preview.updates?.length) {
      if (linkedBuyer) await queueFubBuyerStage(referralId, linkedBuyer);
      return { sent: true, message: 'Paired saved. This referral was already sent to Follow Up Boss.' };
    }
    if (preview.preview.mappingState !== 'ready') {
      return { sent: false, message: `Paired saved. Confirm the Follow Up Boss account for ${preview.preview.fubAssigneeName ?? preview.preview.selectedAgentName}, then retry the send.` };
    }
    const send = await approveMockFubSend({ ...input, expectedAgentId, approvalKey: preview.preview.approvalKey });
    if (!send.ok) return { sent: false, message: 'Paired saved. ' + send.message };
    const { status, steps } = send.result;
    if (status === 'success' && preview.preview.updates?.length) {
      if (linkedBuyer) await queueFubBuyerStage(referralId, linkedBuyer);
      return { sent: true, message: 'Paired and updated the customer in Follow Up Boss.' };
    }
    if (status === 'success' && steps.some(step => step.name === 'add_note' && step.result?.reason === 'awaiting_mc')) {
      return { sent: true, message: 'Paired. The current FUB agent was kept. Add the mortgage consultant details to send the reengagement note.' };
    }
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
