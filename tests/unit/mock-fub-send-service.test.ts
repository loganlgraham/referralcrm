/**
 * @jest-environment node
 */

import { canUseMockFubFixture } from '@/lib/server/fixture-safety';
import { liveFubEnabled, createLiveFubClient, getFubAgentChoices, readIntakeForHandoff } from '@/lib/server/live-fub-handoff';
import { authorizeFubViewer } from '@/lib/server/intelligence-viewer';
import { runMockFubApproval } from '@/lib/fub/mock-fub-orchestrator';
import { approveMockFubSend, readMockFubApprovalPreview, sendNewOosIntakeToFub, sendOnPair } from '@/lib/server/mock-fub-send';
import { REFERRAL_STATUSES } from '@/constants/referrals';
import { IntelligenceAgentLink, IntelligenceLink } from '@/models/intelligence-link';
import { MockFubSendAttempt, FubSendAttempt } from '@/models/mock-fub';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';
import { summarizeFubReferralNotes } from '@/lib/server/fub-referral-notes';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';

jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));
jest.mock('@/lib/server/fub-automation-start', () => ({ ensureFubAuditPlaybook: jest.fn() }));

jest.mock('@/lib/server/fub-referral-notes', () => ({
  ...jest.requireActual('@/lib/server/fub-referral-notes'),
  summarizeFubReferralNotes: jest.fn(async note => note),
}));

jest.mock('@/lib/server/live-fub-handoff', () => ({ liveFubEnabled: jest.fn(), createLiveFubClient: jest.fn(), getFubAgentChoices: jest.fn(), readIntakeForHandoff: jest.fn() }));
jest.mock('@/lib/server/intelligence-viewer', () => ({ authorizeFubViewer: jest.fn() }));
jest.mock('@/lib/fub/mock-fub-orchestrator', () => ({ ...jest.requireActual('@/lib/fub/mock-fub-orchestrator'), runMockFubApproval: jest.fn() }));

jest.mock('@/lib/server/fixture-safety', () => ({
  canUseMockFubFixture: jest.fn(),
}));

jest.mock('@/models/user', () => ({
  User: { findById: jest.fn() },
}));

jest.mock('@/models/referral', () => ({
  Referral: { findById: jest.fn() },
}));

jest.mock('@/models/intelligence-link', () => ({
  IntelligenceAgentLink: { find: jest.fn() },
  IntelligenceLink: { findOne: jest.fn(), create: jest.fn() },
}));

jest.mock('@/models/mock-fub', () => ({
  MockFubSendAttempt: { findOne: jest.fn() },
  FubSendAttempt: { findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() },
}));

const liveClient = { populateFields: jest.fn(), addNote: jest.fn() };

const gateMock = canUseMockFubFixture as jest.MockedFunction<
  typeof canUseMockFubFixture
>;
const userFind = User.findById as jest.Mock;
const referralFind = Referral.findById as jest.Mock;
const agentLinkFind = IntelligenceAgentLink.find as jest.Mock;
const customerLinkFind = IntelligenceLink.findOne as jest.Mock;
const attemptFind = MockFubSendAttempt.findOne as jest.Mock;

function leanChain<T>(value: T) {
  return {
    select: jest.fn(() => ({
      lean: jest.fn(async () => value),
    })),
  };
}

function referralChain(value: Record<string, unknown>) {
  const chain = {
    populate: jest.fn(),
    lean: jest.fn(async () => value),
  };
  chain.populate.mockReturnValue(chain);
  return {
    select: jest.fn(() => chain),
  };
}

function linksChain(value: unknown[]) {
  return {
    select: jest.fn(() => ({
      lean: jest.fn(async () => value),
    })),
  };
}

describe('mock FUB approval preview service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (createLiveFubClient as jest.Mock).mockReturnValue(liveClient);
    liveClient.populateFields.mockResolvedValue({ populated: [], preserved: [] });
    liveClient.addNote.mockResolvedValue({ created: true });
    (liveFubEnabled as jest.Mock).mockReturnValue(false);
    gateMock.mockReturnValue(true);
    userFind.mockReturnValue(
      leanChain({ role: 'admin', active: true, disabled: false }),
    );
    referralFind.mockReturnValue(
      referralChain({
        _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        org: 'AFC',
        ahaBucket: null,
        status: 'New Lead',
        borrower: {
          firstName: 'Taylor',
          lastName: 'Client',
          name: 'Taylor Client',
          email: 'taylor@example.com',
          phone: '303-555-0100',
        },
        buySideAgent: {
          _id: 'cccccccccccccccccccccccc',
          name: 'Manual Agent',
          ahaDesignation: 'AHA',
        },
        assignedAgent: {
          _id: 'dddddddddddddddddddddddd',
          name: 'Suggested Agent',
        },
        agentSelectionSource: 'manual',
        lookingInZip: '80014',
      }),
    );
    agentLinkFind.mockReturnValue(
      linksChain([
        {
          agentId: 'cccccccccccccccccccccccc',
          fubUserId: 71,
          audit: [{ action: 'link', nextPersonId: 71 }],
        },
      ]),
    );
    customerLinkFind.mockReturnValue(leanChain(null));
    attemptFind.mockReturnValue(leanChain(null));
  });

  const actor = { referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa', actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb' };
  const agentId = 'cccccccccccccccccccccccc';
  const session = { user: { id: actor.actorId, role: 'admin' }, expires: '' } as const;

  async function previewKey() {
    const preview = await readMockFubApprovalPreview(actor);
    if (!preview.ok) throw new Error(preview.message);
    return preview.preview.approvalKey;
  }

  const intakeInput = { referralId: actor.referralId, messageId: 'message-1' };
  const newOos = {
    org: 'AHA', status: 'New Lead', clientType: 'Buyer', inboundEmail: { messageId: 'message-1', channel: 'AHA_OOS' },
    borrower: { name: 'Taylor Client', email: 'taylor@example.test' },
  };

  it.each([
    { inboundEmail: { messageId: 'message-1', channel: 'AHA' }, ahaBucket: 'AHA_OOS' },
    { inboundEmail: undefined, ahaBucket: 'AHA_OOS' },
    { inboundEmail: { channel: 'AHA_OOS', messageId: 'another-delivery' } },
    { org: 'AFC' }, { origin: 'agent' }, { status: 'Closed' }, { deletedAt: new Date() },
    { assignedAgent: { _id: agentId, ahaDesignation: 'AHA' } }, { borrower: { name: 'No Contact' } },
  ])('does not auto-send an ineligible import %j', async changes => {
    referralFind.mockReturnValue(referralChain({ ...newOos, ...changes }));
    await sendNewOosIntakeToFub(intakeInput);
    expect(runMockFubApproval).not.toHaveBeenCalled();
    expect(IntelligenceLink.create).not.toHaveBeenCalled();
  });

  it('keeps the intake worker out of preview deployments and away from existing links and attempts', async () => {
    gateMock.mockReturnValue(false);
    await sendNewOosIntakeToFub(intakeInput);
    expect(referralFind).not.toHaveBeenCalled();
    gateMock.mockReturnValue(true);
    referralFind.mockReturnValue(referralChain(newOos));
    customerLinkFind.mockReturnValueOnce(leanChain({ fubPersonId: 42 }));
    await sendNewOosIntakeToFub(intakeInput);
    attemptFind.mockReturnValueOnce(leanChain({ status: 'partial_failure' }));
    await sendNewOosIntakeToFub(intakeInput);
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it('sends new OOS imports under Kristen without a user, agent, MC or automation', async () => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (FubSendAttempt.findOneAndUpdate as jest.Mock).mockReturnValue(leanChain(null));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', personId: 42, steps: [] });
    referralFind.mockReturnValue(referralChain(newOos));
    await sendNewOosIntakeToFub(intakeInput);
    const [handoff, { client }] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff).toMatchObject({
      actorId: null, selectedAgentId: null, route: 'AHA_OOS', earlyRoute: 'AHA_OOS',
      selectionSource: 'auto', fubUserId: 3, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'],
      customFields: {}, mortgageConsultantNote: null, startAuditPlaybook: false, existingPersonId: null,
    });
    expect(userFind).not.toHaveBeenCalled();
    expect(client.startAuditPlaybook).toBeUndefined();
    expect(IntelligenceLink.create).toHaveBeenCalledWith(expect.objectContaining({
      fubPersonId: 42, audit: [expect.objectContaining({ actorId: null, initiatedBy: 'inbound_email' })],
    }));
    (readIntakeForHandoff as jest.Mock).mockResolvedValueOnce({ fields: { mc: 'ChrisL' }, note: 'Original intake' });
    await expect(client.populateFields({ fields: {}, personId: 42 })).resolves.toMatchObject({ mcTag: 'ChrisL' });
    expect(readIntakeForHandoff).toHaveBeenCalledWith('message-1', actor.referralId, 'automatic');
    expect(liveClient.populateFields).toHaveBeenCalledWith(expect.objectContaining({ tags: ['ChrisL'] }));
  });

  it.each(['AGIT', 'AHA'] as const)('handles a %s pairing during the first import without a second send', async designation => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actor.actorId, access: { ok: true } });
    const updateContact = jest.fn();
    (createLiveFubClient as jest.Mock).mockReturnValue({ ...liveClient, updateContact });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (FubSendAttempt.findOneAndUpdate as jest.Mock).mockReturnValue(leanChain(null));
    (FubSendAttempt.updateOne as jest.Mock).mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
    referralFind.mockReturnValue(referralChain(newOos));
    (runMockFubApproval as jest.Mock).mockImplementationOnce(async handoff => {
      const attempt = { ...handoff, initiatedBy: 'inbound_email', selectedAgentId: null, personId: 42 };
      (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain({ ...attempt, status: 'running' }));
      referralFind.mockReturnValue(referralChain({ ...newOos, status: 'Paired',
        assignedAgent: { _id: agentId, name: 'Jordan Agent', ahaDesignation: designation } }));
      const paired = await sendOnPair(actor.referralId, session, agentId);
      if (designation === 'AGIT') {
        expect(paired?.message).toMatch(/queued/i);
        const [filter, change] = (FubSendAttempt.updateOne as jest.Mock).mock.calls[0];
        expect(filter).toMatchObject({ initiatedBy: 'inbound_email', intakeFinishedAt: null, earlyRoute: 'AHA_OOS' });
        expect(change.$set.pairedRequest).toEqual({ actorId: actor.actorId, agentId });
        (FubSendAttempt.findOneAndUpdate as jest.Mock).mockReturnValue(leanChain(change.$set));
      } else {
        expect(paired?.message).toMatch(/manual review/i);
        expect(FubSendAttempt.updateOne).not.toHaveBeenCalled();
      }
      expect(updateContact).not.toHaveBeenCalled();
      (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain({ ...attempt, status: 'success',
        steps: [{ name: 'assign_agent', status: 'succeeded', result: { assignedUserId: 3 } }] }));
      customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
      return { status: 'success', personId: 42, steps: [] };
    });
    await sendNewOosIntakeToFub(intakeInput);
    expect(runMockFubApproval).toHaveBeenCalledTimes(1);
    expect(updateContact).toHaveBeenCalledTimes(designation === 'AGIT' ? 1 : 0);
    if (designation === 'AGIT') expect(updateContact).toHaveBeenCalledWith(expect.objectContaining({
      route: 'AGIT', intakeRoute: 'AHA_OOS', expectedOwnerId: 3, personId: 42, customFields: { customOOSFirst: 'Jordan', customOOSLast: 'Agent' },
    }));
    expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
  });

  it('finishes an interrupted automatic OOS push before updating the same record on AGIT pairing', async () => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actor.actorId, access: { ok: true } });
    const updateContact = jest.fn();
    (createLiveFubClient as jest.Mock).mockReturnValue({ ...liveClient, updateContact });
    (FubSendAttempt.updateOne as jest.Mock).mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
    const find = FubSendAttempt.findOne as jest.Mock;
    find.mockReturnValue(leanChain(null));
    referralFind.mockReturnValue(referralChain(newOos));
    (runMockFubApproval as jest.Mock).mockResolvedValueOnce({ status: 'partial_failure', personId: 42, steps: [] });
    (FubSendAttempt.findOneAndUpdate as jest.Mock).mockReturnValue(leanChain(null));
    await sendNewOosIntakeToFub(intakeInput);
    const [initial] = (runMockFubApproval as jest.Mock).mock.calls[0];
    const previous = { ...initial, initiatedBy: 'inbound_email', personId: 42, status: 'partial_failure', steps: [
      { name: 'assign_agent', status: 'succeeded', result: { assignedUserId: 3 } },
    ] };
    find.mockReturnValue(leanChain(previous));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    referralFind.mockReturnValue(referralChain({ ...newOos, status: 'Paired',
      assignedAgent: { _id: agentId, name: 'Jordan Agent', ahaDesignation: 'AGIT' } }));
    (runMockFubApproval as jest.Mock).mockImplementationOnce(async handoff => {
      expect(handoff).toMatchObject({ approvalKey: initial.approvalKey, selectedAgentId: null, existingPersonId: 42,
        earlyRoute: 'AHA_OOS', startAuditPlaybook: false });
      find.mockReturnValue(leanChain({ ...previous, status: 'success' }));
      return { status: 'success', personId: 42, steps: previous.steps };
    });
    await expect(sendOnPair(actor.referralId, session, agentId)).resolves.toMatchObject({ sent: true });
    expect(updateContact).toHaveBeenCalledTimes(1);
    expect(updateContact).toHaveBeenCalledWith(expect.objectContaining({
      route: 'AGIT', intakeRoute: 'AHA_OOS', personId: 42, expectedOwnerId: 3,
      customFields: { customOOSFirst: 'Jordan', customOOSLast: 'Agent' },
    }));
    expect(IntelligenceLink.create).toHaveBeenCalledTimes(1);
    expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
  });

  it.each(['AHA', 'AHA_OOS', 'AGIT'].flatMap(designation =>
    REFERRAL_STATUSES.map(status => ({ designation, status }))
  ))('allows a manual $designation push at $status without moving the referral', async ({ designation, status }) => {
    const referral = {
      origin: 'agent', clientType: 'Buyer', status, buyStatus: status,
      assignedAgent: { _id: agentId, name: 'Agent', ahaDesignation: designation },
      borrower: { name: 'Taylor Client' },
    };
    referralFind.mockReturnValue(referralChain(referral));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', personId: 42, steps: [] });
    const approvalKey = await previewKey();
    await expect(approveMockFubSend({ ...actor, approvalKey })).resolves.toMatchObject({ ok: true });
    expect(runMockFubApproval).toHaveBeenCalledWith(expect.objectContaining({
      startAuditPlaybook: designation === 'AHA' && ['New Lead', 'Paired', 'In Communication', 'Active Lead'].includes(status),
      fubUserId: designation === 'AHA' ? 71 : 3,
      selectedAgentId: agentId,
    }), expect.anything());
    expect(referral).toMatchObject({ status, buyStatus: status });
  });

  it.each(['AHA_OOS', 'AGIT', 'AHA'] as const)('requires one explicit choice and saves %s separately for retries', async designation => {
    const referral = {
      inboundEmail: { channel: 'AHA' }, borrower: { name: 'Taylor Client', email: 'taylor@example.test' },
      status: 'New Lead', assignedAgent: null,
    };
    referralFind.mockReturnValue(referralChain(referral));
    const approvalKey = await previewKey();
    expect(await readMockFubApprovalPreview(actor)).toMatchObject({ preview: { needsDesignation: true } });
    await expect(approveMockFubSend({ ...actor, approvalKey })).resolves.toMatchObject({ ok: false });
    expect(runMockFubApproval).not.toHaveBeenCalled();
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'partial_failure', personId: null, steps: [] });
    await approveMockFubSend({ ...actor, approvalKey, designation });
    const [handoff] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff).toMatchObject({
      earlyRoute: designation, route: designation, selectedAgentId: null, fubUserId: designation === 'AHA' ? 2 : 3,
      assignedLenderId: 6, startAuditPlaybook: false, mortgageConsultantNote: null, customFields: {},
      tags: designation === 'AHA' ? ['AFCLead'] : designation === 'AGIT' ? ['OOS Referral', 'AFCLead', 'AGIT'] : ['OOS Referral', 'AFCLead'],
    });
    expect(handoff.approvalKey).not.toBe(approvalKey);
    expect(handoff.note.body).not.toMatch(/assigned agent|selected agent/i);
    expect(handoff.referralNotesSummary).toBeUndefined();
    expect(referral.assignedAgent).toBeNull();
    attemptFind.mockReturnValue(leanChain({ ...handoff, status: 'partial_failure', personId: 42 }));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    expect(await readMockFubApprovalPreview(actor)).toMatchObject({
      preview: { designation, attemptStatus: 'partial_failure', approvalKey: handoff.approvalKey },
    });
    await expect(approveMockFubSend({ ...actor, approvalKey, designation: 'AGIT' })).resolves.toMatchObject({ ok: false });
    await expect(approveMockFubSend({ ...actor, approvalKey: handoff.approvalKey })).resolves.toMatchObject({ ok: true });
    expect(runMockFubApproval).toHaveBeenCalledTimes(2);
  });

  it('blocks an early choice if the customer or assignment changed while the dialog was open', async () => {
    const referral = { borrower: { phone: '303-555-0123' }, status: 'New Lead' };
    referralFind.mockReturnValue(referralChain(referral));
    const approvalKey = await previewKey();
    referral.borrower.phone = '303-555-0124';
    await expect(approveMockFubSend({ ...actor, approvalKey, designation: 'AGIT' })).resolves.toMatchObject({ ok: false });
    referral.borrower.phone = '303-555-0123';
    referralFind.mockReturnValue(referralChain({ ...referral, assignedAgent: { _id: agentId, ahaDesignation: 'AHA' } }));
    await expect(approveMockFubSend({ ...actor, approvalKey, designation: 'AGIT' })).resolves.toMatchObject({ ok: false });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it('requires an email or phone before creating an early FUB record', async () => {
    referralFind.mockReturnValue(referralChain({ borrower: { name: 'Taylor Client' } }));
    await expect(approveMockFubSend({ ...actor, approvalKey: await previewKey(), designation: 'AGIT' })).resolves.toMatchObject({ ok: false });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it('sends only the available MC fields and defers an incomplete note without asking about an assigned agent', async () => {
    referralFind.mockReturnValue(referralChain({
      status: 'Paired', borrower: { email: 'taylor@example.test' }, lender: { name: 'Morgan Example' },
      assignedAgent: { _id: agentId, name: 'Taylor Agent', ahaDesignation: 'AGIT' },
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [] });
    await approveMockFubSend({ ...actor, approvalKey: await previewKey() });
    expect(runMockFubApproval).toHaveBeenCalledWith(expect.objectContaining({
      selectedAgentId: agentId, mortgageConsultantNote: null,
      customFields: { customMCFirst: 'Morgan', customMCLast: 'Example', customOOSFirst: 'Taylor', customOOSLast: 'Agent' },
    }), expect.anything());
  });

  it('keeps the automatic Paired precondition and uses the buy-side stage for a dual-sided referral', async () => {
    referralFind.mockReturnValue(referralChain({
      status: 'Paired', buyStatus: 'Closed', clientType: 'Both',
      buySideAgent: { _id: agentId, name: 'Agent', ahaDesignation: 'AHA' },
    }));
    const approvalKey = await previewKey();
    await expect(approveMockFubSend({ ...actor, approvalKey, expectedAgentId: agentId }))
      .resolves.toMatchObject({ ok: false, code: 'not_paired' });
    expect(runMockFubApproval).not.toHaveBeenCalled();
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [] });
    await approveMockFubSend({ ...actor, approvalKey });
    expect(runMockFubApproval).toHaveBeenCalledWith(expect.objectContaining({ startAuditPlaybook: false }), expect.anything());
  });

  it('rechecks the live stage before starting the automation after notes', async () => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [] });
    await approveMockFubSend({ ...actor, approvalKey: await previewKey() });
    const [, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    referralFind.mockReturnValue(referralChain({ status: 'Under Contract',
      buySideAgent: { _id: agentId, ahaDesignation: 'AHA' } }));
    await expect(dependencies.client.startAuditPlaybook({ personId: 42, operationKey: 'audit' }))
      .resolves.toMatchObject({ skipped: true });
    expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
  });

  it('recognizes its own saved link on retry but blocks a change from OOS to AGIT with the same assignee', async () => {
    const agent = { _id: agentId, name: 'Agent', ahaDesignation: 'AHA_OOS' };
    referralFind.mockReturnValue(referralChain({ status: 'Active Lead', assignedAgent: agent }));
    const approvalKey = await previewKey();
    attemptFind.mockReturnValue(leanChain({ status: 'partial_failure', selectedAgentId: agentId, fubUserId: 3, personId: 42, approvalKey }));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    expect(await previewKey()).toBe(approvalKey);
    agent.ahaDesignation = 'AGIT';
    await expect(readMockFubApprovalPreview(actor)).resolves.toMatchObject({ ok: false, code: 'approval_changed' });
    await expect(approveMockFubSend({ ...actor, approvalKey })).resolves.toMatchObject({ ok: false, code: 'approval_changed' });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it.each([null, 43])('protects a customer link changed to %s during a partial send', async (fubPersonId) => {
    const approvalKey = await previewKey();
    attemptFind.mockReturnValue(leanChain({ status: 'partial_failure', selectedAgentId: agentId, fubUserId: 71, personId: 42, approvalKey }));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId }));
    await expect(approveMockFubSend({ ...actor, approvalKey })).resolves.toMatchObject({ ok: false, code: 'approval_changed' });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it.each([false, true])('syncs a prior link without repeating intake on pairing (preserved owner %s)', async preserved => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actor.actorId, access: { ok: true } });
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain({
      status: 'success', personId: 42, approvalKey: 'already-sent',
      steps: [{ name: 'assign_agent', status: 'succeeded', result: { assignmentPreserved: preserved } }],
    }));
    await expect(sendOnPair(actor.referralId, session, agentId))
      .resolves.toMatchObject({ sent: true, message: expect.stringContaining('already sent') });
    if (preserved) expect(queueFubBuyerStage).not.toHaveBeenCalled();
    else expect(queueFubBuyerStage).toHaveBeenCalledWith(actor.referralId, 42);
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it('applies newly available MC details on Paired with no agent only after a successful early send', async () => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actor.actorId, access: { ok: true } });
    referralFind.mockReturnValue(referralChain({ status: 'Paired', borrower: { email: 'customer@example.test' }, lender: { name: 'Chris Leo' } }));
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    expect(await sendOnPair(actor.referralId, session, '')).toBeNull();
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain({
      status: 'success', personId: 42, approvalKey: 'early-send', earlyRoute: 'AGIT', fubUserId: 3,
      steps: [{ name: 'assign_agent', status: 'succeeded', result: { assignedUserId: 3 } }],
    }));
    const updateContact = jest.fn();
    (createLiveFubClient as jest.Mock).mockReturnValue({ ...liveClient, updateContact });
    (FubSendAttempt.updateOne as jest.Mock).mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
    await expect(sendOnPair(actor.referralId, session, '')).resolves.toMatchObject({ sent: true });
    expect(queueFubBuyerStage).toHaveBeenCalledWith(actor.referralId, 42);
    expect(updateContact).toHaveBeenCalledWith(expect.objectContaining({
      route: 'AGIT', personId: 42, expectedOwnerId: 3, customFields: expect.objectContaining({ customMCLast: 'Leo' }),
    }));
    expect(liveClient.addNote).toHaveBeenCalledTimes(1);
    expect(runMockFubApproval).not.toHaveBeenCalled();
    expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
  });

  it('retains a completed send after unassignment without reviving an old customer link', async () => {
    referralFind.mockReturnValue(referralChain({ status: 'Closed', assignedAgent: null }));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: null }));
    attemptFind.mockReturnValue(leanChain({ status: 'success', personId: 42, approvalKey: 'already-sent' }));
    await expect(readMockFubApprovalPreview(actor)).resolves.toMatchObject({
      ok: true, preview: { attemptStatus: 'success', existingPersonId: null, approvalKey: 'already-sent' },
    });
    expect(getFubAgentChoices).not.toHaveBeenCalled();
    expect(agentLinkFind).not.toHaveBeenCalled();
  });

  it('fails closed when the live coordinator directory is unavailable', async () => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (getFubAgentChoices as jest.Mock).mockRejectedValueOnce(new Error('Directory unavailable'));
    referralFind.mockReturnValue(referralChain({ status: 'New Lead', assignedAgent: { _id: agentId, ahaDesignation: 'AGIT' } }));
    await expect(readMockFubApprovalPreview(actor)).resolves.toMatchObject({ ok: false, code: 'directory_unavailable' });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it.each([
    { assignedAgent: { _id: agentId }, code: 'designation_missing' },
  ])('reports $code even with an AHA mailbox', async ({ assignedAgent, code }) => {
    referralFind.mockReturnValue(referralChain({ inboundEmail: { channel: 'AHA' }, assignedAgent }));
    await expect(readMockFubApprovalPreview(actor)).resolves.toMatchObject({ ok: false, code });
    expect(runMockFubApproval).not.toHaveBeenCalled();
  });

  it('shows the current manual override and its verified mapping', async () => {
    const result = await readMockFubApprovalPreview({
      referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    });

    expect(result).toMatchObject({
      ok: true,
      preview: {
        customerName: 'Taylor Client',
        selectedAgentName: 'Manual Agent',
        selectionSource: 'manual',
        mappingState: 'ready',
        existingPersonId: null,
        attemptStatus: null,
      },
    });
    if (!result.ok) throw new Error('Expected preview');
    expect(result.preview.approvalKey).toMatch(/^[a-f0-9]{64}$/u);
  });

  it.each(['AHA', 'AHA_OOS', 'AGIT'])('adds the raw MC tag for %s but starts the playbook only for AHA', async designation => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const referralId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 72, name: 'Kristen Truong' }]);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    (readIntakeForHandoff as jest.Mock).mockResolvedValue({ fields: { Source: 'JasonCr', 'So: (Source)': 'Google Search' }, note: 'Original intake' });
    referralFind.mockReturnValue(referralChain({
      org: 'AHA', status: 'Paired', inboundEmail: { channel: designation === 'AHA' ? 'AHA_OOS' : 'AHA', messageId: 'archived-intake' },
      source: 'Google Search', borrower: { name: 'Taylor Client' },
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: designation },
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });
    await expect(sendOnPair(referralId, session, agentId)).resolves.toMatchObject({ sent: true });
    expect(queueFubBuyerStage).toHaveBeenCalledWith(referralId, 42);
    const [handoff, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff.tags).toEqual(designation === 'AHA' ? ['AFCLead'] :
      designation === 'AGIT' ? ['OOS Referral', 'AFCLead', 'AGIT'] : ['OOS Referral', 'AFCLead']);
    expect(handoff.startAuditPlaybook).toBe(designation === 'AHA');
    expect(handoff.fubUserId).toBe(designation === 'AHA' ? 71 : 72);
    expect(handoff.leadSource).toBe(designation === 'AHA' ? 'AFC' : undefined);
    expect(handoff.allowReengagement).toBe(designation === 'AHA');
    expect(readIntakeForHandoff).not.toHaveBeenCalled();
    await dependencies.client.populateFields({ personId: 42, fields: handoff.intakeFields, operationKey: 'fields' });
    expect(liveClient.populateFields).toHaveBeenCalledWith(expect.objectContaining({ tags: ['JasonCr'] }));
    if (handoff.startAuditPlaybook) {
      await dependencies.client.startAuditPlaybook({ personId: 42, operationKey: 'automation' });
      expect(ensureFubAuditPlaybook).toHaveBeenCalledWith({ personId: 42, referralId, actorId });
    } else {
      expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
    }
  });

  it.each([
    { channel: 'AHA', designation: 'AHA_OOS', clientType: 'Buyer', includesOos: true },
    { channel: 'AHA_OOS', designation: 'AHA', clientType: 'Buyer', includesOos: false },
    { channel: 'AHA', designation: 'AHA_OOS', clientType: 'Seller', includesOos: true },
    { channel: 'AHA_OOS', designation: 'AGIT', clientType: 'Buyer', includesOos: true },
    { channel: 'AHA', designation: 'AGIT', clientType: 'Seller', includesOos: true },
  ])('maps $designation contacts for $channel / $clientType using the referral route', async ({ channel, designation, clientType, includesOos }) => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const referralId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    const routedAgent = { _id: agentId, name: 'Jordan van Buren', email: 'agent@example.test', phone: '(970) 555-0142', ahaDesignation: designation };
    const referralQuery = referralChain({
      org: 'AHA', status: 'Paired', clientType, inboundEmail: { channel, messageId: 'archived-intake' },
      source: 'JasonCr', lender: { name: 'Morgan Consultant', email: 'mc@example.test', phone: '+1 (303) 555-0101' },
      borrower: { name: 'Taylor Client', email: 'borrower@example.test', phone: '720-555-0100' },
      ...(clientType === 'Seller' ? { sellSideAgent: routedAgent } : { buySideAgent: routedAgent }),
      assignedAgent: { _id: 'dddddddddddddddddddddddd', name: 'Old Assignment', email: 'old-agent@example.test', phone: '303-555-0199' },
    });
    referralFind.mockReturnValue(referralQuery);
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 72, name: 'Kristen Truong' }]);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    (readIntakeForHandoff as jest.Mock).mockResolvedValue({ fields: { Source: 'JasonCr' }, note: 'Original intake' });
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });

    await expect(sendOnPair(referralId, session, agentId)).resolves.toMatchObject({ sent: true });
    const [handoff, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff.customFields).toEqual({
      customMCFirst: 'Morgan', customMCLast: 'Consultant', customMCEmail: 'mc@example.test', customMCPhone: '303-555-0101',
      ...(includesOos ? {
        customOOSFirst: 'Jordan', customOOSLast: 'van Buren', customOOSEmail: 'agent@example.test', customOOSPhone: '970-555-0142',
      } : {}),
    });
    const populatedAgentColumns = referralQuery.select.mock.results[0].value.populate.mock.calls
      .find(([path]: [string]) => path.includes('assignedAgent'))?.[1];
    expect(populatedAgentColumns).toMatch(/\bemail\b/);
    expect(populatedAgentColumns).toMatch(/\bphone\b/);
    expect(handoff.intakeFields).toMatchObject({ borrowerEmail: 'borrower@example.test', borrowerPhone: '720-555-0100' });
    await dependencies.client.populateFields({ personId: 42, fields: handoff.intakeFields, customFields: handoff.customFields, operationKey: 'fields' });
    expect(liveClient.populateFields).toHaveBeenCalledWith(expect.objectContaining({ customFields: handoff.customFields }));
  });

  it.each(['AHA', 'AHA_OOS', 'AGIT'].flatMap(channel => [
    { channel, borrower: { name: 'Taylor Client' }, clientName: 'Taylor Client' },
    { channel, borrower: { firstName: 'Taylor', lastName: 'Client' }, clientName: 'Taylor Client' },
    { channel, borrower: {}, clientName: null },
  ]))('summarizes visible notes for $channel with client $clientName only when sending', async ({ channel, borrower, clientName }) => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 72, name: 'Kristen Truong' }]);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    const referralQuery = referralChain({
      org: 'AHA', status: 'Paired', inboundEmail: { channel: 'AHA' },
      borrower,
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: channel },
      initialNotes: 'Legacy private note',
      notes: [
        { content: 'Client needs help with a FSBO contract.', authorName: 'Kristen Truong' },
        { content: 'Private details', hiddenFromAgent: true },
        { content: 'Follow up Friday', hiddenFromMc: true },
      ],
    });
    referralFind.mockReturnValue(referralQuery);
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: true });
    expect(referralQuery.select).toHaveBeenCalledWith(expect.stringContaining(' notes '));
    const [handoff, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff.referralNotesSummary.body).toContain('Note author: Kristen Truong\n• Client needs help with a FSBO contract.');
    expect(handoff.referralNotesSummary.body).toContain('Follow up Friday');
    expect(handoff.referralNotesSummary.body).not.toMatch(/Private details|Legacy private/);
    expect(handoff.note.body).not.toContain('Legacy private');
    expect(handoff.intakeFields).not.toHaveProperty('initialNotes');
    expect(handoff.mortgageConsultantNote).toBeNull();
    expect(summarizeFubReferralNotes).not.toHaveBeenCalled();
    await dependencies.client.addNote({ personId: 42, note: handoff.referralNotesSummary, operationKey: 'summary' });
    expect(summarizeFubReferralNotes).toHaveBeenCalledWith(handoff.referralNotesSummary, clientName);
    expect(liveClient.addNote).toHaveBeenCalledWith(expect.objectContaining({ note: handoff.referralNotesSummary }));
    expect(readIntakeForHandoff).not.toHaveBeenCalled();
  });

  it.each([
    { channel: undefined, designation: 'AHA', expectedSource: 'AFC' },
    { channel: 'AHA', designation: 'AHA', expectedSource: 'AFC' },
    { channel: 'AHA_OOS', designation: 'AHA', expectedSource: 'AFC' },
  ])('uses source $expectedSource for channel $channel and agent designation $designation', async ({ channel, designation, expectedSource }) => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    referralFind.mockReturnValue(referralChain({
      org: 'AFC', origin: 'admin', status: 'Paired', borrower: { name: 'Taylor Client' },
      lender: { name: 'Chris Leo' },
      ...(channel ? { inboundEmail: { channel } } : {}),
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: designation },
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: true });
    expect(runMockFubApproval).toHaveBeenCalledWith(expect.objectContaining({
      selectedAgentId: agentId, existingPersonId: 42, fubUserId: 71, tags: ['AFCLead'], assignedLenderId: 6,
      leadSource: expectedSource, allowReengagement: true,
      reengagementNote: expect.objectContaining({ body: expect.stringContaining('following up with Taylor. The MC is Chris Leo') }),
      mortgageConsultantNote: expect.objectContaining({ body: expect.stringContaining('Chris Leo') }),
    }), expect.anything());
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, 'different-agent')).resolves.toMatchObject({ sent: false });
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', access: { ok: false } });
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: false });
    expect(runMockFubApproval).toHaveBeenCalledTimes(1);
  });

  it.each([
    { intake: null, expectedTag: 'ChristopherL', hidden: false },
    { intake: { fields: { mc: 'JasonCr' }, note: '' }, expectedTag: 'JasonCr', hidden: false },
    { intake: { fields: { mc: 'JasonR', notes: 'Private text' }, note: 'Private text' }, expectedTag: 'JasonR', hidden: true },
  ])('uses the saved intake summary when the email is missing, blank or hidden ($expectedTag)', async ({ intake, expectedTag, hidden }) => {
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (readIntakeForHandoff as jest.Mock).mockResolvedValueOnce(intake);
    referralFind.mockReturnValue(referralChain({
      status: 'In Communication', inboundEmail: { messageId: 'old-email', channel: 'AHA' },
      borrower: { name: 'Taylor Client', phone: '303-555-0100' }, lender: { name: 'Chris Leo' },
      assignedAgent: { _id: agentId, name: 'Jordan Agent', ahaDesignation: 'AHA' },
      source: 'MarketingX', estPurchasePriceCents: 45000000, lookingInZip: '01234',
      initialNotes: 'MC: Chris Leo (source: ChristopherL)\n\nOriginal text',
      notes: [
        { authorRole: 'system', authorName: 'Inbound Email Import', content: hidden ? 'Private text' : 'Updated text', hiddenFromAgent: hidden },
        { authorRole: 'admin', content: 'Call Friday' },
      ],
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValueOnce({ status: 'success', steps: [], personId: 42 });
    const approvalKey = await previewKey();
    await approveMockFubSend({ ...actor, approvalKey });
    const [handoff, { client }] = (runMockFubApproval as jest.Mock).mock.calls[0];
    await client.populateFields({ personId: 42, fields: handoff.intakeFields, customFields: handoff.customFields });
    await client.addNote({ personId: 42, note: handoff.note });
    expect(readIntakeForHandoff).toHaveBeenCalledTimes(1);
    expect(readIntakeForHandoff).toHaveBeenCalledWith('old-email', actor.referralId, 'manual');
    expect(liveClient.populateFields).toHaveBeenCalledWith(expect.objectContaining({
      tags: [expectedTag], fields: expect.objectContaining({ estimatedPurchasePrice: '450000', referrioLookingInZip: '01234' }),
    }));
    const { note } = liveClient.addNote.mock.calls[0][0];
    expect(note.label).toBe('Referrio AHA intake summary');
    expect(note.body).toContain('Assigned Agent: Jordan Agent');
    expect(note.body).toContain('Estimated Purchase Price: $450,000');
    expect(note.referralUrl).toBe('https://referrio.app/referrals/' + actor.referralId);
    expect(JSON.stringify([liveClient.populateFields.mock.calls, note])).not.toMatch(/Private text|Original text/);
    if (!hidden) expect(note.body).toContain('Initial Notes: Updated text');
    expect(handoff.referralNotesSummary.body).toContain('Call Friday');
  });

  it('assigns paired OOS customers to Kristen while retaining the selected Referrio agent and original intake', async () => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 71, name: 'Manual Agent' }, { id: 72, name: 'Kristen Truong' }]);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    (readIntakeForHandoff as jest.Mock).mockResolvedValue({ fields: { source: 'Original source' }, note: 'Original OOS email' });
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    referralFind.mockReturnValue(referralChain({
      org: 'AHA', ahaBucket: 'AHA', inboundEmail: { channel: 'AHA', messageId: 'original-email' },
      status: 'Paired', borrower: { name: 'OOS Client' }, lender: { name: 'Umed Yatimov' },
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: 'AHA_OOS' },
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });
    await expect(readMockFubApprovalPreview({ referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa', actorId })).resolves.toMatchObject({
      ok: true, preview: { selectedAgentName: 'Manual Agent', fubAssigneeName: 'Kristen Truong', mappingState: 'ready' },
    });
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: true });
    expect(agentLinkFind).not.toHaveBeenCalled();
    expect(runMockFubApproval).toHaveBeenCalledWith(expect.objectContaining({
      selectedAgentId: agentId, selectedAgentName: 'Manual Agent', existingPersonId: 42, fubUserId: 72, tags: ['OOS Referral', 'AFCLead'], assignedLenderId: 6,
      leadSource: undefined, allowReengagement: false,
      mortgageConsultantNote: expect.objectContaining({ body: 'Mortgage consultant: Umed Yatimov\nEmail: umed.yatimov@americanfinancing.net\nPhone: 303-557-4207' }),
      note: expect.objectContaining({ referralUrl: 'https://referrio.app/referrals/aaaaaaaaaaaaaaaaaaaaaaaa' }),
    }), expect.anything());

    const [handoff, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(readIntakeForHandoff).not.toHaveBeenCalled();
    await dependencies.client.populateFields({ personId: 42, fields: handoff.intakeFields, operationKey: 'fields' });
    await dependencies.client.addNote({ personId: 42, note: handoff.note, operationKey: 'note' });
    expect(liveClient.populateFields).toHaveBeenCalledWith(expect.objectContaining({ fields: expect.objectContaining({ source: 'Original source' }) }));
    expect(liveClient.addNote).toHaveBeenCalledWith(expect.objectContaining({ note: expect.objectContaining({ body: 'Original OOS email', referralUrl: 'https://referrio.app/referrals/aaaaaaaaaaaaaaaaaaaaaaaa' }) }));
    expect(readIntakeForHandoff).toHaveBeenCalledTimes(1);

    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 71, name: 'Manual Agent' }]);
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: false, message: expect.stringContaining('Kristen Truong') });
    (getFubAgentChoices as jest.Mock).mockResolvedValue([{ id: 72, name: 'Kristen Truong' }, { id: 73, name: 'Kristen Truong' }]);
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: false });
    expect(runMockFubApproval).toHaveBeenCalledTimes(1);
  });

  it('sends MC fields and the reengagement note without loading the original email or changing the agent', async () => {
    const actorId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const agentId = 'cccccccccccccccccccccccc';
    const session = { user: { id: actorId, role: 'admin' }, expires: '' } as const;
    (liveFubEnabled as jest.Mock).mockReturnValue(true);
    (authorizeFubViewer as jest.Mock).mockResolvedValue({ role: 'admin', userId: actorId, access: { ok: true } });
    (FubSendAttempt.findOne as jest.Mock).mockReturnValue(leanChain(null));
    customerLinkFind.mockReturnValue(leanChain({ fubPersonId: 42 }));
    referralFind.mockReturnValue(referralChain({
      org: 'AHA', status: 'Paired', inboundEmail: { channel: 'AHA', messageId: 'unavailable-email' },
      initialNotes: 'MC: Chris Leo (source: ChristopherL)',
      borrower: { firstName: 'Mary Ann', name: 'Mary Ann Client' }, lender: { name: 'Chris Leo' },
      buySideAgent: { _id: agentId, name: 'Selected Agent', ahaDesignation: 'AHA' },
    }));
    (runMockFubApproval as jest.Mock).mockImplementationOnce(async (input, dependencies) => {
      expect(input.allowReengagement).toBe(true);
      await dependencies.client.populateFields({ personId: 42, fields: {}, customFields: input.customFields, operationKey: 'fields' });
      await dependencies.client.addNote({ personId: 42, note: input.reengagementNote, operationKey: 'reengagement' });
      return { status: 'success', personId: 42, steps: [{ name: 'assign_agent', result: { assignmentPreserved: true } }] };
    });
    await expect(sendOnPair('aaaaaaaaaaaaaaaaaaaaaaaa', session, agentId)).resolves.toMatchObject({ sent: true, message: expect.stringContaining('current agent was kept') });
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
    expect(readIntakeForHandoff).not.toHaveBeenCalled();
    expect(liveClient.populateFields).toHaveBeenCalledWith({
      personId: 42, fields: {}, operationKey: 'fields',
      customFields: { customMCFirst: 'Chris', customMCLast: 'Leo', customMCEmail: 'christopher.leo@americanfinancing.net', customMCPhone: '720-213-3005' },
    });
    expect(summarizeFubReferralNotes).not.toHaveBeenCalled();
    expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
    expect(liveClient.addNote).toHaveBeenCalledTimes(1);
    expect(liveClient.addNote).toHaveBeenCalledWith(expect.objectContaining({ note: expect.objectContaining({
      body: 'Reengaged with AFC - back on the scene! Reach out to the MC to touch base before following up with Mary Ann. The MC is Chris Leo, christopher.leo@americanfinancing.net, 720-213-3005',
    }) }));
  });

  it('reports missing and ambiguous selected-agent mappings', async () => {
    agentLinkFind.mockReturnValueOnce(linksChain([]));
    await expect(
      readMockFubApprovalPreview({
        referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      }),
    ).resolves.toMatchObject({
      ok: true,
      preview: { mappingState: 'missing' },
    });

    agentLinkFind.mockReturnValueOnce(
      linksChain([
        {
          agentId: 'cccccccccccccccccccccccc',
          fubUserId: 71,
          audit: [{ action: 'link', nextPersonId: 71 }],
        },
        {
          agentId: 'eeeeeeeeeeeeeeeeeeeeeeee',
          fubUserId: 71,
          audit: [{ action: 'link', nextPersonId: 71 }],
        },
      ]),
    );
    await expect(
      readMockFubApprovalPreview({
        referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      }),
    ).resolves.toMatchObject({
      ok: true,
      preview: { mappingState: 'ambiguous' },
    });
  });

  it('rejects a disabled admin before loading the referral', async () => {
    userFind.mockReturnValue(
      leanChain({
        role: 'admin',
        active: true,
        disabled: false,
        status: ' InActive ',
      }),
    );

    await expect(
      readMockFubApprovalPreview({
        referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      }),
    ).resolves.toMatchObject({ ok: false, code: 'not_admin' });
    expect(referralFind).not.toHaveBeenCalled();
  });
});
