/** @jest-environment node */
import { Types } from 'mongoose';

import { createMockFubSteps } from '@/lib/fub/mock-fub-journal';
import type { MockFubApprovalInput } from '@/lib/fub/mock-fub-orchestrator';
import { FUB_NEW_LEAD_AUDIT_PLAYBOOK } from '@/lib/fub/automations';
import { createMongooseMockFubAttemptRepository, createMongooseMockFubPersonRepository } from '@/lib/server/mock-fub-store';
import { MockFubPerson, MockFubSendAttempt } from '@/models/mock-fub';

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
