/** @jest-environment node */
import { Types } from 'mongoose';

import { createMockFubSteps } from '@/lib/fub/mock-fub-journal';
import type { MockFubApprovalInput } from '@/lib/fub/mock-fub-orchestrator';
import { FUB_NEW_LEAD_AUDIT_PLAYBOOK } from '@/lib/fub/automations';
import { readCustomerLink, writeCustomerLink } from '@/lib/server/intelligence-links';
import { createMongooseMockFubAttemptRepository, createMongooseMockFubPersonRepository } from '@/lib/server/mock-fub-store';
import { IntelligenceAgentLink, IntelligenceLink } from '@/models/intelligence-link';
import { FubSendAttempt, MockFubPerson, MockFubSendAttempt } from '@/models/mock-fub';

jest.mock('@/lib/server/fixture-safety', () => ({ canUseMockFubFixture: () => true }));
jest.mock('@/lib/server/live-fub-handoff', () => ({ liveFubEnabled: () => false }));

const approval: MockFubApprovalInput = {
  fixtureRunId: 'run-1', referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa', approvalKey: 'approval',
  actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb', customer: { firstName: 'Test', lastName: 'Client', name: 'Test Client', email: '', phone: '' },
  selectedAgentId: 'cccccccccccccccccccccccc', selectedAgentName: 'Test Agent', selectionSource: 'auto',
  fubUserId: 71, existingPersonId: null, intakeFields: {}, note: { key: 'intake', label: 'Intake', body: 'Details' },
};

function leanResult(value: unknown) {
  return { lean: jest.fn().mockResolvedValue(value) } as any;
}

afterEach(() => jest.restoreAllMocks());

describe('automatic OOS email audit', () => {
  const adminId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  const auto: MockFubApprovalInput = {
    ...approval, actorId: null, selectedAgentId: null, selectedAgentName: '',
    route: 'AHA_OOS', earlyRoute: 'AHA_OOS', fubUserId: 3,
  };
  const identity = {
    organization: 'AHA' as const, fubAccountId: 'fixture', referralId: approval.referralId, participantKey: 'borrower',
  };
  const systemEntry = {
    action: 'link', initiatedBy: 'inbound_email', actorId: null, at: new Date('2026-12-15T15:00:00Z'),
    previousPersonId: null, nextPersonId: 501,
  };

  it('keeps the original system actor when an admin resumes an automatic attempt', async () => {
    const find = jest.spyOn(MockFubSendAttempt, 'findOne').mockReturnValue(leanResult(null));
    const create = jest.spyOn(MockFubSendAttempt, 'create').mockImplementation(async (input: unknown) => {
      const doc = new MockFubSendAttempt(input);
      await doc.validate();
      return doc;
    });
    const repository = createMongooseMockFubAttemptRepository();
    const created = await repository.getOrCreate(auto);
    expect(created).toMatchObject({ initiatedBy: 'inbound_email', actorId: null, selectedAgentId: null });
    expect(new FubSendAttempt(created).validateSync()).toBeUndefined();

    find.mockReturnValue(leanResult({ ...created, status: 'partial_failure' }));
    const retry = await repository.getOrCreate({ ...auto, actorId: adminId });
    expect(retry).toMatchObject({ _id: created._id, initiatedBy: 'inbound_email', actorId: null });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it.each([
    { initiatedBy: 'admin', earlyRoute: 'AHA_OOS' },
    { initiatedBy: undefined, earlyRoute: 'AHA_OOS' },
    { initiatedBy: 'inbound_email', earlyRoute: 'AHA' },
    { initiatedBy: 'inbound_email', earlyRoute: 'AGIT' },
  ])('requires an actor for $initiatedBy / $earlyRoute', ({ initiatedBy, earlyRoute }) => {
    const doc = new FubSendAttempt({
      ...auto, customerName: auto.customer.name, approvedAt: new Date(), initiatedBy, earlyRoute, route: earlyRoute,
    });
    expect(doc.validateSync()?.errors.actorId).toBeDefined();
  });

  it('preserves the system link and records the correcting admin on the next entry', async () => {
    const existing = new IntelligenceLink({ ...identity, fubPersonId: 501, audit: [systemEntry] });
    expect(existing.validateSync()).toBeUndefined();
    const find = jest.spyOn(IntelligenceLink, 'findOne').mockReturnValue(leanResult(existing.toObject()));
    const update = jest.spyOn(IntelligenceLink, 'findOneAndUpdate').mockResolvedValue(null);
    const at = '2026-12-15T16:00:00.000Z';
    const result = await writeCustomerLink({ ...identity, actorId: adminId, personId: 502, at });
    expect(result).toMatchObject({ ok: true, link: { fubPersonId: 502 } });
    const saved = update.mock.calls[0][1].$set;
    expect(saved.audit).toEqual([
      systemEntry,
      { action: 'correct', actorId: new Types.ObjectId(adminId), at: new Date(at), previousPersonId: 501, nextPersonId: 502 },
    ]);
    const corrected = new IntelligenceLink({ ...identity, ...saved });
    expect(corrected.validateSync()).toBeUndefined();
    find.mockReturnValue(leanResult(corrected.toObject()));
    const read = await readCustomerLink(identity);
    expect(read?.audit).toEqual([
      { ...systemEntry, at: systemEntry.at.toISOString() },
      { action: 'correct', actorId: adminId, at, previousPersonId: 501, nextPersonId: 502 },
    ]);
  });

  it('rejects an unauthored manual correction to a system-created link', async () => {
    const existing = new IntelligenceLink({ ...identity, fubPersonId: 501, audit: [systemEntry] });
    jest.spyOn(IntelligenceLink, 'findOne').mockReturnValue(leanResult(existing.toObject()));
    const update = jest.spyOn(IntelligenceLink, 'findOneAndUpdate').mockResolvedValue(null);
    await expect(writeCustomerLink({ ...identity, actorId: '', personId: 502, at: new Date().toISOString() }))
      .resolves.toEqual({ ok: false, reason: 'actor' });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    { initiatedBy: undefined, action: 'link' },
    { initiatedBy: 'admin', action: 'link' },
    { initiatedBy: 'inbound_email', action: 'correct' },
    { initiatedBy: 'inbound_email', action: 'unlink' },
  ])('requires a customer link actor for $initiatedBy / $action', (entry) => {
    const doc = new IntelligenceLink({ ...identity, audit: [{ ...systemEntry, ...entry }] });
    expect(doc.validateSync()?.errors['audit.0.actorId']).toBeDefined();
  });

  it('never allows an inbound email to create an agent mapping without an actor', () => {
    const doc = new IntelligenceAgentLink({
      organization: identity.organization, fubAccountId: identity.fubAccountId, agentId: approval.selectedAgentId,
      fubUserId: 71, audit: [systemEntry],
    });
    expect(doc.validateSync()?.errors['audit.0.actorId']).toBeDefined();
  });
});

it('preserves a completed legacy journal when new handoffs request the audit playbook', async () => {
  const legacy = {
    ...approval, _id: new Types.ObjectId(), status: 'success', approvedAt: new Date(),
    steps: createMockFubSteps(approval.fixtureRunId, approval.referralId).map((step) => ({ ...step, status: 'succeeded' })),
  };
  jest.spyOn(MockFubSendAttempt, 'findOne').mockReturnValue(leanResult(legacy));
  const create = jest.spyOn(MockFubSendAttempt, 'create');
  const result = await createMongooseMockFubAttemptRepository().getOrCreate({ ...approval, startAuditPlaybook: true });
  expect(result.status).toBe('success');
  expect(result.steps).toHaveLength(4);
  expect(result.steps.every((step) => step.status === 'succeeded')).toBe(true);
  expect(create).not.toHaveBeenCalled();
});

it.each([false, true])('creates the optional playbook step only for new opted-in attempts (%s)', async (startAuditPlaybook) => {
  jest.spyOn(MockFubSendAttempt, 'findOne').mockReturnValue(leanResult(null));
  jest.spyOn(MockFubSendAttempt, 'create').mockImplementation(async (input: any) => ({ toObject: () => ({ ...input, _id: new Types.ObjectId() }) }));
  const result = await createMongooseMockFubAttemptRepository().getOrCreate({ ...approval, startAuditPlaybook });
  expect(result.steps).toHaveLength(startAuditPlaybook ? 5 : 4);
  expect(result.steps.some((step) => step.name === 'start_automation')).toBe(startAuditPlaybook);
});

it('atomically appends a mock enrollment without replacing notes, fields, or other automation history', async () => {
  const enrollment = { id: 501, automationId: 1, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'running' };
  const person = {
    fixtureRunId: 'run-1', personId: 501, referralId: approval.referralId, firstName: 'Test', lastName: 'Client',
    email: '', phone: '', assignedUserId: 71, fields: { source: 'Keep' }, notes: [],
    automationEnrollments: [enrollment], operationKeys: ['run-1:ref-1:start_automation'],
  };
  const update = jest.spyOn(MockFubPerson, 'findOneAndUpdate').mockReturnValue(leanResult(person));
  const result = await createMongooseMockFubPersonRepository().save(person);
  expect(result.automationEnrollments).toEqual([enrollment]);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({
    operationKeys: { $ne: 'run-1:ref-1:start_automation' },
    'automationEnrollments.automationId': { $ne: 1 },
    'automationEnrollments.name': { $ne: FUB_NEW_LEAD_AUDIT_PLAYBOOK },
  }), {
    $push: { automationEnrollments: enrollment },
    $addToSet: { operationKeys: 'run-1:ref-1:start_automation' },
  }, { new: true });
});

it('retains the stored enrollment when another worker already performed the operation', async () => {
  const enrollment = { id: 400, automationId: 1, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'running' };
  const person = {
    fixtureRunId: 'run-1', personId: 501, referralId: approval.referralId, firstName: 'Test', lastName: 'Client',
    email: '', phone: '', assignedUserId: 71, fields: {}, notes: [], automationEnrollments: [{ ...enrollment, id: 501 }],
    operationKeys: ['current:start_automation'],
  };
  jest.spyOn(MockFubPerson, 'findOneAndUpdate').mockReturnValue(leanResult(null));
  jest.spyOn(MockFubPerson, 'findOne').mockReturnValue(leanResult({ ...person, automationEnrollments: [enrollment], operationKeys: ['previous:start_automation'] }));
  const result = await createMongooseMockFubPersonRepository().save(person);
  expect(result.automationEnrollments).toEqual([enrollment]);
  expect(result.operationKeys).toEqual(['previous:start_automation']);
});

it('overwrites only explicitly supplied custom fields while retaining concurrent values for omitted fields', async () => {
  const customFields = { customMCFirst: '$literal-name', customMCEmail: 'current-mc@example.test' };
  const person = {
    fixtureRunId: 'run-1', personId: 501, referralId: approval.referralId, firstName: 'Test', lastName: 'Client',
    email: 'borrower@example.test', phone: '720-555-0100', assignedUserId: 71,
    fields: { ...customFields, customOOSFirst: 'Stale snapshot', source: 'Keep' }, notes: [],
    operationKeys: ['run-1:ref-1:populate_fields'],
  };
  const update = jest.spyOn(MockFubPerson, 'findOneAndUpdate').mockReturnValue(leanResult(person));
  await createMongooseMockFubPersonRepository().save(person, customFields);

  const updates = (update.mock.calls[0][1] as Array<{ $set: Record<string, unknown> }>)[0].$set;
  expect(updates['fields.customMCFirst']).toEqual({ $literal: '$literal-name' });
  expect(updates['fields.customMCEmail']).toEqual({ $literal: 'current-mc@example.test' });
  expect(updates['fields.customOOSFirst']).toMatchObject({ $cond: expect.any(Array) });
  expect(updates['fields.source']).toMatchObject({ $cond: expect.any(Array) });
  expect(updates).not.toHaveProperty('email');
  expect(updates).not.toHaveProperty('phone');
});
