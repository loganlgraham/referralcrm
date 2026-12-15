/** @jest-environment node */

import { Types } from 'mongoose';
import { MockFubOperationError, type MockFubClient } from '@/lib/fub/mock-fub-orchestrator';
import type { VerifiedAgentMapping } from '@/lib/fub/fub-send-policy';
import type { FubReferralRoute } from '@/lib/referral-routing';
import { applyContactUpdate, planContactUpdate, type SendReceipt } from '@/lib/server/fub-contact-update';
import { FubSendAttempt, MockFubSendAttempt, type FubContactUpdateState, type MockFubStepRecord } from '@/models/mock-fub';

jest.mock('@/models/mock-fub', () => ({
  FubSendAttempt: { updateOne: jest.fn() },
  MockFubSendAttempt: { updateOne: jest.fn() },
}));

const referralId = '1234567890abcdef12345678';
const personId = 421;
const agent = {
  _id: new Types.ObjectId(), ahaDesignation: 'AGIT', name: 'Jordan Van Buren',
  email: 'jordan@example.test', phone: '(970) 555-0111',
};
const ahaAgent = { ...agent, ahaDesignation: 'AHA' };
const lender = { _id: new Types.ObjectId(), name: 'Rene Lee', email: 'rene@example.test', phone: '+1 (303) 555-0101' };
const mcFields = { customMCFirst: 'Rene', customMCLast: 'Lee', customMCEmail: lender.email, customMCPhone: '303-555-0101' };
const agentFields = { customOOSFirst: 'Jordan', customOOSLast: 'Van Buren', customOOSEmail: agent.email, customOOSPhone: '970-555-0111' };
const resolveAgent = jest.fn(async (_id: string): Promise<VerifiedAgentMapping | null> => ({ state: 'ready', fubUserId: 77 }));
const writes = MockFubSendAttempt.updateOne as jest.Mock;

function step(name: MockFubStepRecord['name'], result: Record<string, unknown>): MockFubStepRecord {
  return { name, result, status: 'succeeded', operationKey: 'initial:' + name, attempts: 1 };
}

function receipt(route: FubReferralRoute = 'AGIT'): SendReceipt {
  const fubUserId = route === 'AHA' ? 2 : 3;
  return {
    _id: new Types.ObjectId(), status: 'success', approvalKey: 'first-push', personId, earlyRoute: route, route,
    selectedAgentId: null, selectedAgentName: '', selectionSource: 'manual', fubUserId,
    steps: [
      step('resolve_customer', { created: true, personId }),
      step('assign_agent', { assignedUserId: fubUserId }),
      step('populate_fields', { customFields: {} }),
      step('add_note', { intakeNoteComplete: true, referralNotesSummaryComplete: true }),
    ],
  };
}

function plan(saved: SendReceipt, referral: Record<string, unknown> = {}, link: number | null = personId) {
  return planContactUpdate(saved, referralId, { status: 'Paired', ...referral }, link, resolveAgent);
}

const state = (changes: Partial<FubContactUpdateState>): FubContactUpdateState => ({
  revision: 1, actorId: 'admin', at: new Date(), status: 'success', ...changes,
});

beforeEach(() => {
  jest.clearAllMocks();
  writes.mockReset();
});

describe('planning additions to a sent referral', () => {
  it.each([['AHA', 'AHA agent'], ['AHA_OOS', 'OOS agent'], ['AGIT', 'AGIT agent']] as const)(
    'keeps an early %s send successful while waiting for both contacts', async (route, label) => {
      const { preview, plan: update } = await plan(receipt(route));
      expect(preview).toMatchObject({ designation: route, attemptStatus: 'success', waitingFor: [label, 'mortgage consultant'] });
      expect(update).toBeUndefined();
      expect(resolveAgent).not.toHaveBeenCalled();
    },
  );

  it.each(['AGIT', 'AHA_OOS'] as const)('adds %s and MC fields to Kristen’s customer regardless of intake', async route => {
    const saved = receipt(route);
    const referral = { assignedAgent: { ...agent, ahaDesignation: route }, lender, inboundEmail: { channel: 'AHA' } };
    const { plan: update, preview } = await plan(saved, referral);
    expect(update).toMatchObject({ route, personId, expectedOwnerId: 3, audit: false, fields: { ...agentFields, ...mcFields } });
    expect(update?.transferToUserId).toBeUndefined();
    expect(update?.note?.body).toContain('Rene Lee');
    expect(preview.updates).toEqual([route === 'AGIT' ? 'AGIT agent' : 'OOS agent', 'mortgage consultant']);
    expect(resolveAgent).not.toHaveBeenCalled();
    expect(preview.approvalKey).not.toBe(saved.approvalKey);
    expect((await plan(saved, referral)).preview.approvalKey).toBe(preview.approvalKey);
    expect((await plan(saved, { ...referral, lender: { ...lender, phone: '303-555-0133' } })).preview.approvalKey).not.toBe(preview.approvalKey);
  });

  it('adds only missing fields and defers the consultant note until there is a complete contact', async () => {
    const saved = receipt();
    saved.steps[2] = step('populate_fields', { customFields: { customMCFirst: 'Rene', customMCLast: 'Lee' } });
    saved.contactUpdate = state({ agentId: String(agent._id), fields: { customOOSFirst: 'Jordan', customOOSLast: 'Van Buren' } });
    const partial = await plan(saved, { assignedAgent: agent, lender: { ...lender, phone: null } });
    expect(partial.plan?.fields).toEqual({ customMCEmail: lender.email, customOOSEmail: agent.email, customOOSPhone: '970-555-0111' });
    expect(partial.plan?.confirmedFields).toEqual({
      customMCFirst: 'Rene', customMCLast: 'Lee', customOOSFirst: 'Jordan', customOOSLast: 'Van Buren',
    });
    expect(partial.plan?.note).toBeNull();
    expect(partial.preview.waitingFor).not.toContain('mortgage consultant');
    saved.contactUpdate = state({ fields: { ...agentFields, customMCEmail: lender.email } });
    const complete = await plan(saved, { assignedAgent: agent, lender });
    expect(complete.plan?.fields).toEqual({ customMCPhone: '303-555-0101' });
    expect(complete.plan?.confirmedFields).toEqual({ customMCFirst: 'Rene', customMCLast: 'Lee', customMCEmail: lender.email });
    expect(complete.plan?.note?.key).toBe('referrio-mortgage-consultant:' + referralId);
    expect(complete.preview.updates).toEqual(['mortgage consultant']);
  });

  it('lets the first AGIT agent complete an OOS push and keeps that designation on later MC updates', async () => {
    const saved = receipt('AHA_OOS');
    saved.steps[2] = step('populate_fields', { mcTag: 'JasonCr', tags: ['Unrelated'], customFields: {} });
    const first = await plan(saved, { assignedAgent: agent, source: 'Google Search' });
    expect(first.preview).toMatchObject({ designation: 'AGIT', updates: ['AGIT agent'] });
    expect(first.plan).toMatchObject({
      personId, expectedOwnerId: 3, route: 'AGIT', intakeRoute: 'AHA_OOS', mcTag: 'JasonCr',
      fields: agentFields, audit: false,
    });
    saved.contactUpdate = state({ agentId: String(agent._id), agentRoute: 'AGIT', fields: agentFields });
    const second = await plan(saved, { assignedAgent: agent, lender });
    expect(second.preview.updates).toEqual(['mortgage consultant']);
    expect(second.plan).toMatchObject({ route: 'AGIT', mcTag: 'JasonCr', fields: mcFields, audit: false });
    expect((await plan(saved, { assignedAgent: { ...agent, ahaDesignation: 'AHA_OOS' } })).preview.review).toBeTruthy();
  });

  it('checks tags without adding placeholder fields when only the AGIT designation is known', async () => {
    const saved = receipt('AHA_OOS');
    saved.steps[2] = step('populate_fields', { tags: ['Unrelated'], mcTag: 'Not a valid MC' });
    const first = await plan(saved, { assignedAgent: { _id: agent._id, ahaDesignation: 'AGIT' } });
    expect(first.plan).toMatchObject({ route: 'AGIT', intakeRoute: 'AHA_OOS', fields: {}, expectedOwnerId: 3 });
    expect(first.plan?.mcTag).toBeUndefined();
  });

  it('does not convert an OOS record with an already confirmed agent into AGIT', async () => {
    const saved = receipt('AHA_OOS');
    saved.contactUpdate = state({ agentId: String(agent._id), fields: agentFields });
    expect((await plan(saved, { assignedAgent: agent })).preview.review).toBeTruthy();
    expect((await plan({ ...receipt('AHA_OOS'), earlyRoute: undefined, selectedAgentId: agent._id },
      { assignedAgent: agent })).preview.review).toBeTruthy();
  });

  it('holds the entire early OOS update for manual review if an AHA agent is assigned', async () => {
    const saved = receipt('AHA_OOS');
    const result = await plan(saved, { assignedAgent: ahaAgent, lender });
    expect(result.preview.review).toMatch(/manual review.*OOS.*AHA/i);
    expect(result.plan).toBeUndefined();
    expect(resolveAgent).not.toHaveBeenCalled();
  });

  it('uses the sell agent for a seller and waits for the buy agent on a dual-sided referral', async () => {
    const contacts = { sellSideAgent: agent, assignedAgent: agent };
    expect((await plan(receipt(), { ...contacts, clientType: 'Seller' })).plan?.fields).toEqual(agentFields);
    expect((await plan(receipt(), { ...contacts, clientType: 'Both' })).plan).toBeUndefined();
  });

  it('shows the missing AGIT details once the partial agent fields are confirmed, then adds just the phone', async () => {
    const saved = receipt();
    const partial = { ...agent, phone: null };
    const before = await plan(saved, { assignedAgent: partial });
    const fields = { customOOSFirst: 'Jordan', customOOSLast: 'Van Buren', customOOSEmail: agent.email };
    expect(before.plan?.fields).toEqual(fields);
    expect(before.preview.waitingFor).not.toContain('AGIT agent');
    saved.contactUpdate = state({ fields, agentId: String(agent._id) });
    const waiting = await plan(saved, { assignedAgent: partial });
    expect(waiting.plan).toBeUndefined();
    expect(waiting.preview.waitingFor).toContain('AGIT agent');
    const after = await plan(saved, { assignedAgent: agent });
    expect(after.plan?.fields).toEqual({ customOOSPhone: '970-555-0111' });
    expect(after.plan?.confirmedFields).toEqual(fields);
  });

  it.each([
    ['New Lead', true], ['Paired', true], ['In Communication', true], ['Active Lead', true],
    ['Under Contract', false], ['Closed', false], ['Lost', false], ['Terminated', false],
  ] as const)('transfers a temporary broker assignment at %s, with audit eligibility determined by the buy stage', async (buyStatus, audit) => {
    const result = await plan(receipt('AHA'), {
      clientType: 'Both', buySideAgent: ahaAgent, sellSideAgent: agent, buyStatus, status: audit ? 'Closed' : 'Paired',
    });
    expect(result.plan).toMatchObject({ fields: {}, expectedOwnerId: 2, transferToUserId: 77, audit });
    expect(result.preview.updates).toEqual(['AHA agent']);
    expect(resolveAgent).toHaveBeenCalledWith(String(ahaAgent._id));
  });

  it.each([null, { state: 'missing' }, { state: 'ambiguous' }, { state: 'ready', fubUserId: 6 }, { state: 'ready', fubUserId: 2 }] as const)(
    'holds transfers to an unverified, lender or temporary broker account (%j)', async mapping => {
      resolveAgent.mockResolvedValueOnce(mapping);
      const result = await plan(receipt('AHA'), { assignedAgent: ahaAgent });
      expect(result.preview.review).toBeTruthy();
      expect(result.plan).toBeUndefined();
    },
  );

  it.each([{ created: false, personId }, { created: true, personId: 99 }])('requires proof of creation for an AHA transfer (%j)', async proof => {
    const saved = receipt('AHA');
    saved.steps[0] = step('resolve_customer', proof);
    const result = await plan(saved, { assignedAgent: ahaAgent });
    expect(result.preview.review).toBeTruthy();
    expect(result.plan).toBeUndefined();
    expect(resolveAgent).not.toHaveBeenCalled();
  });

  it('keeps an existing owner and supplies just the deferred reengagement note once', async () => {
    const saved = receipt('AHA');
    saved.steps[0] = step('resolve_customer', { created: false, personId });
    saved.steps[1] = step('assign_agent', { assignmentPreserved: true, assignedUserId: 87, previousUserId: 87 });
    saved.steps[3] = { ...step('add_note', { skipped: true, reason: 'awaiting_mc' }), status: 'skipped' };
    const referral = { borrower: { name: 'Taylor Client' }, assignedAgent: ahaAgent, lender };
    const { plan: update } = await plan(saved, referral);
    expect(update).toMatchObject({ expectedOwnerId: 87, audit: false, fields: mcFields });
    expect(update?.transferToUserId).toBeUndefined();
    expect(update?.note?.key).toBe('referrio-reengagement:' + referralId);
    expect(update?.note?.body).toContain('following up with Taylor');
    expect(resolveAgent).not.toHaveBeenCalled();
    saved.steps[3] = step('add_note', { created: true });
    expect((await plan(saved, referral)).plan?.note).toBeNull();
  });

  it('uses legacy assignment evidence, omits a delivered MC note and leaves unproven routes alone', async () => {
    const saved = { ...receipt(), route: undefined, earlyRoute: undefined, selectedAgentId: agent._id };
    const referral = { assignedAgent: agent, lender };
    expect((await plan(saved, referral)).plan).toBeUndefined();
    saved.steps[1] = step('assign_agent', { assignedUserId: 3, tags: ['AFCLead', 'OOS Referral', 'AGIT'] });
    saved.steps[2] = step('populate_fields', { customFields: mcFields });
    saved.steps[3] = step('add_note', { mortgageConsultantNoteComplete: true });
    expect((await plan(saved, referral)).plan).toMatchObject({ route: 'AGIT', fields: agentFields, note: null });
  });

  it.each([null, 99, -1])('holds a missing or changed link (%s)', async linkedId => {
    const result = await plan(receipt(), { lender }, linkedId);
    expect(result.preview.review).toMatch(/linked customer/i);
    expect(result.plan).toBeUndefined();
  });

  it.each([
    ['original FUB owner', { fubUserId: 12 }],
    ['original agent', { selectedAgentId: new Types.ObjectId() }],
    ['original mortgage consultant', { consultantId: 'other-consultant' }],
    ['designation', { route: 'AHA_OOS' }],
    ['updated agent', { contactUpdate: state({ agentId: 'other-agent' }) }],
    ['updated consultant phone', { contactUpdate: state({ fields: { customMCPhone: '303-555-0139' } }) }],
    ['updated agent email', { contactUpdate: state({ fields: { customOOSEmail: 'other@example.test' } }) }],
  ] as const)('requires review when the %s conflicts', async (_label, changes) => {
    const result = await plan({ ...receipt(), ...changes }, { assignedAgent: agent, lender });
    expect(result.preview.review).toBeTruthy();
    expect(result.plan).toBeUndefined();
  });

  it.each([['running', 0, 'running'], ['running', 121_000, 'ambiguous'], ['ambiguous', 0, 'ambiguous']] as const)(
    'withholds updates for %s attempts aged %d ms', async (status, age, expected) => {
      const saved = { ...receipt('AHA'), contactUpdate: state({ status, at: new Date(Date.now() - age) }) };
      const result = await plan(saved, { assignedAgent: ahaAgent, lender });
      expect(result.preview.attemptStatus).toBe(expected);
      expect(result.plan).toBeUndefined();
      expect(resolveAgent).not.toHaveBeenCalled();
    },
  );
});

function harness() {
  const history: FubContactUpdateState[] = [];
  writes.mockImplementation(async (_filter, patch) => {
    // Mongo persists each checkpoint separately, even as the local state object changes.
    history.push(structuredClone(patch.$set.contactUpdate));
    return { matchedCount: 1, modifiedCount: 1 };
  });
  const client = {
    updateContact: jest.fn().mockResolvedValue(undefined),
    addNote: jest.fn().mockResolvedValue({ created: true }),
    startAuditPlaybook: jest.fn().mockResolvedValue({ enrollmentId: 54 }),
    resolveCustomer: jest.fn(), assignAgent: jest.fn(), populateFields: jest.fn(),
  } satisfies MockFubClient;
  const linkMatches = jest.fn(async () => true);
  async function apply(saved: SendReceipt, referral: Record<string, unknown>) {
    const { plan: update, preview } = await plan(saved, referral);
    if (!update) throw new Error('No update planned for the fixture');
    return applyContactUpdate({
      receipt: saved, actorId: 'admin', approvalKey: preview.approvalKey, plan: update, live: false, client, linkMatches,
    });
  }
  const latest = (saved: SendReceipt) => ({ ...saved, contactUpdate: history.at(-1)! });
  return { client, linkMatches, apply, latest, history };
}

describe('applying updates to the original customer', () => {
  it.each(['agent', 'consultant'])('fills the %s first and sends each detail once, even when the other contact arrives later', async first => {
    const { client, apply, latest } = harness();
    const saved = receipt();
    const both = { assignedAgent: agent, lender };
    const agentFirst = first === 'agent';
    await apply(saved, agentFirst ? { assignedAgent: agent } : { lender });
    expect(client.updateContact).toHaveBeenCalledWith(expect.objectContaining({
      personId, expectedOwnerId: 3, route: 'AGIT', customFields: agentFirst ? agentFields : mcFields,
    }));
    expect((await apply(latest(saved), both)).status).toBe('success');
    expect(client.updateContact).toHaveBeenLastCalledWith(expect.objectContaining({
      personId, expectedOwnerId: 3, route: 'AGIT', customFields: agentFirst ? mcFields : agentFields,
    }));
    expect(latest(saved).contactUpdate).toMatchObject({
      revision: 2, status: 'success', fields: { ...agentFields, ...mcFields }, noteSent: true, actorId: 'admin',
    });
    expect((await plan(latest(saved), both)).plan).toBeUndefined();
    expect(client.addNote).toHaveBeenCalledTimes(1);
    expect(client.resolveCustomer).not.toHaveBeenCalled();
    expect(client.assignAgent).not.toHaveBeenCalled();
    expect(client.populateFields).not.toHaveBeenCalled();
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    expect(FubSendAttempt.updateOne).not.toHaveBeenCalled();
  });

  it('requires an exclusive revision claim before writing and stops a duplicate request', async () => {
    const { client, apply } = harness();
    const saved = receipt();
    writes.mockResolvedValueOnce({ modifiedCount: 0 });
    const results = await Promise.all([apply(saved, { lender }), apply(saved, { lender })]);
    expect(results.map(result => result.status).sort()).toEqual(['running', 'success']);
    expect(writes.mock.calls[0][0]).toMatchObject({
      _id: saved._id, personId, status: 'success', 'contactUpdate.revision': { $exists: false },
      'contactUpdate.status': { $nin: ['running', 'ambiguous'] },
    });
    expect(client.updateContact).toHaveBeenCalledTimes(1);
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });

  it('never starts the playbook on a late transfer, even if the MC arrives after the transfer', async () => {
    const { client, apply, latest } = harness();
    const saved = receipt('AHA');
    await apply(saved, { status: 'Closed', assignedAgent: ahaAgent });
    expect(client.updateContact).toHaveBeenCalledWith(expect.objectContaining({ expectedOwnerId: 2, transferToUserId: 77 }));
    await apply(latest(saved), { assignedAgent: ahaAgent, lender });
    expect(client.updateContact).toHaveBeenLastCalledWith(expect.objectContaining({ expectedOwnerId: 77 }));
    expect(client.updateContact.mock.calls[1][0].transferToUserId).toBeUndefined();
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    expect(resolveAgent).toHaveBeenCalledTimes(1);
  });

  it.each(['addNote', 'startAuditPlaybook'] as const)('resumes after a definite %s failure without replaying a transfer or completed notes', async operation => {
    const { client, apply, latest, history } = harness();
    const saved = receipt('AHA');
    const referral = { assignedAgent: ahaAgent, lender };
    client[operation].mockRejectedValueOnce(new MockFubOperationError('definitive', 'unavailable', 'Try again.', 503));
    expect((await apply(saved, referral)).status).toBe('partial_failure');
    expect(history[1]).toMatchObject({ status: 'running', fields: mcFields, transfer: { userId: 77 }, auditPending: true });
    const retry = latest(saved);
    expect(retry.contactUpdate).toMatchObject({ status: 'partial_failure', transfer: { userId: 77 }, auditPending: true });
    expect(await apply(retry, referral)).toMatchObject({ status: 'success', recovered: true, personId });
    expect(client.updateContact).toHaveBeenLastCalledWith(expect.objectContaining({
      expectedOwnerId: 77, customFields: {},
    }));
    expect(client.updateContact.mock.calls[1][0].transferToUserId).toBeUndefined();
    const attempts = client[operation].mock.calls;
    expect(attempts).toHaveLength(2);
    expect(attempts[1][0].operationKey).toBe(attempts[0][0].operationKey);
    expect(client.addNote).toHaveBeenCalledTimes(operation === 'addNote' ? 2 : 1);
    expect(client.startAuditPlaybook).toHaveBeenCalledTimes(operation === 'addNote' ? 1 : 2);
    expect(latest(saved).contactUpdate).toMatchObject({ revision: 2, noteSent: true, auditPending: false });
    expect((await plan(latest(saved), referral)).plan).toBeUndefined();
  });

  it.each([0, 1, 2])('rechecks the link before every write and stops if it changes after %d steps', async count => {
    const { client, linkMatches, apply, latest } = harness();
    const saved = receipt('AHA');
    const referral = { assignedAgent: ahaAgent, lender };
    for (let index = 0; index < count; index++) linkMatches.mockResolvedValueOnce(true);
    linkMatches.mockResolvedValueOnce(false);
    expect((await apply(saved, referral)).status).toBe('partial_failure');
    expect(client.updateContact).toHaveBeenCalledTimes(count > 0 ? 1 : 0);
    expect(client.addNote).toHaveBeenCalledTimes(count > 1 ? 1 : 0);
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    const result = await plan(latest(saved), referral);
    expect(result.preview.review).toMatch(/linked FUB customer changed/i);
    expect(result.plan).toBeUndefined();
  });

  it('clears a pending audit when the final eligibility check skips it, preserving the previous transfer', async () => {
    const { client, apply, latest } = harness();
    const transfer = { userId: 77, beganAt: new Date(), at: new Date() };
    const saved = {
      ...receipt('AHA'),
      contactUpdate: state({ status: 'partial_failure', agentId: String(ahaAgent._id), transfer, auditPending: true }),
    };
    client.startAuditPlaybook.mockResolvedValueOnce({ skipped: true, reason: 'no_longer_eligible' });
    const referral = { assignedAgent: ahaAgent, status: 'Closed' };
    expect(await apply(saved, referral)).toMatchObject({ status: 'success', recovered: true });
    expect(latest(saved).contactUpdate).toMatchObject({ transfer, auditPending: false });
    expect(client.updateContact.mock.calls[0][0].transferToUserId).toBeUndefined();
    expect((await plan(latest(saved), referral)).plan).toBeUndefined();
  });

  it('preserves FUB conflicts for review without claiming the disputed fields', async () => {
    const { client, apply, latest } = harness();
    const saved = receipt();
    client.updateContact.mockRejectedValueOnce(new MockFubOperationError('definitive', 'conflict', 'Existing email differs.', 409));
    await apply(saved, { lender });
    expect(latest(saved).contactUpdate.fields).toBeUndefined();
    expect(client.addNote).not.toHaveBeenCalled();
    const result = await plan(latest(saved), { lender });
    expect(result.preview.review).toContain('Existing email differs.');
    expect(result.plan).toBeUndefined();
  });

  it.each(['updateContact', 'addNote', 'startAuditPlaybook'] as const)('never replays an uncertain %s result', async operation => {
    const { client, apply, latest } = harness();
    const saved = receipt('AHA');
    const referral = { assignedAgent: ahaAgent, lender };
    client[operation].mockRejectedValueOnce(operation === 'updateContact'
      ? new MockFubOperationError('ambiguous', 'timeout', 'No confirmation.')
      : new Error('Interrupted'));
    expect((await apply(saved, referral)).status).toBe('ambiguous');
    const next = await plan(latest(saved), referral);
    expect(next.preview.attemptStatus).toBe('ambiguous');
    expect(next.plan).toBeUndefined();
    expect(client[operation]).toHaveBeenCalledTimes(1);
  });
});
