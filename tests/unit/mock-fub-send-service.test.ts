/**
 * @jest-environment node
 */

import { canUseMockFubFixture } from '@/lib/server/fixture-safety';
import { liveFubEnabled, createLiveFubClient, getFubAgentChoices, readIntakeForHandoff } from '@/lib/server/live-fub-handoff';
import { authorizeFubViewer } from '@/lib/server/intelligence-viewer';
import { runMockFubApproval } from '@/lib/fub/mock-fub-orchestrator';
import { readMockFubApprovalPreview, sendOnPair } from '@/lib/server/mock-fub-send';
import { IntelligenceAgentLink, IntelligenceLink } from '@/models/intelligence-link';
import { MockFubSendAttempt, FubSendAttempt } from '@/models/mock-fub';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';
import { summarizeFubReferralNotes } from '@/lib/server/fub-referral-notes';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';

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
  IntelligenceLink: { findOne: jest.fn() },
}));

jest.mock('@/models/mock-fub', () => ({
  MockFubSendAttempt: { findOne: jest.fn() },
  FubSendAttempt: { findOne: jest.fn() },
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

  it.each(['AHA', 'AHA_OOS'])('adds the raw MC tag for %s but starts the playbook only for AHA', async channel => {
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
      org: 'AHA', status: 'Paired', inboundEmail: { channel, messageId: 'archived-intake' },
      source: 'Google Search', borrower: { name: 'Taylor Client' },
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: 'AHA' },
    }));
    (runMockFubApproval as jest.Mock).mockResolvedValue({ status: 'success', steps: [], personId: 42 });
    await expect(sendOnPair(referralId, session, agentId)).resolves.toMatchObject({ sent: true });
    const [handoff, dependencies] = (runMockFubApproval as jest.Mock).mock.calls[0];
    expect(handoff.tags).toEqual(channel === 'AHA' ? ['AFCLead'] : ['OOS Referral', 'AFCLead']);
    expect(handoff.startAuditPlaybook).toBe(channel === 'AHA');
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
    { channel: 'AHA', designation: 'AHA_OOS', clientType: 'Buyer', includesOos: false },
    { channel: 'AHA_OOS', designation: 'AHA', clientType: 'Buyer', includesOos: true },
    { channel: 'AHA_OOS', designation: 'AHA', clientType: 'Seller', includesOos: true },
  ])('maps current contacts for $channel / $clientType using the referral route', async ({ channel, designation, clientType, includesOos }) => {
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

  it.each(['AHA', 'AHA_OOS'].flatMap(channel => [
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
      org: 'AHA', status: 'Paired', inboundEmail: { channel },
      borrower,
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: 'AHA' },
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
    expect(handoff.mortgageConsultantNote.body).toBe('Mortgage consultant contact information has not been provided.');
    expect(summarizeFubReferralNotes).not.toHaveBeenCalled();
    await dependencies.client.addNote({ personId: 42, note: handoff.referralNotesSummary, operationKey: 'summary' });
    expect(summarizeFubReferralNotes).toHaveBeenCalledWith(handoff.referralNotesSummary, clientName);
    expect(liveClient.addNote).toHaveBeenCalledWith(expect.objectContaining({ note: handoff.referralNotesSummary }));
    expect(readIntakeForHandoff).not.toHaveBeenCalled();
  });

  it.each([
    { channel: undefined, designation: 'AHA', expectedSource: 'AFC' },
    { channel: 'AHA', designation: 'AHA', expectedSource: 'AFC' },
    { channel: 'AHA', designation: 'AHA_OOS', expectedSource: undefined },
    { channel: 'AHA', designation: 'AGIT', expectedSource: undefined },
    { channel: 'AHA', designation: undefined, expectedSource: undefined },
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
      org: 'AHA', ahaBucket: 'AHA', inboundEmail: { channel: 'AHA_OOS', messageId: 'original-email' },
      status: 'Paired', borrower: { name: 'OOS Client' }, lender: { name: 'Umed Yatimov' },
      buySideAgent: { _id: agentId, name: 'Manual Agent', ahaDesignation: 'AHA' },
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
