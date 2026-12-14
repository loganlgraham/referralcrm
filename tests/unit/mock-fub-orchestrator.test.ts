import {
  MockFubOperationError,
  runMockFubApproval,
  type MockFubApprovalInput,
  type MockFubAttemptRepository,
  type MockFubClient,
} from '@/lib/fub/mock-fub-orchestrator';
import { createMockFubSteps } from '@/lib/fub/mock-fub-journal';
import type { MockFubSendAttemptRecord } from '@/models/mock-fub';
import { FUB_NEW_LEAD_AUDIT_PLAYBOOK } from '@/lib/fub/automations';

const approval: MockFubApprovalInput = {
  fixtureRunId: 'fixture-run-1',
  referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  approvalKey: 'approval-1',
  actorId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  customer: {
    firstName: 'Taylor',
    lastName: 'Client',
    name: 'Taylor Client',
    email: 'taylor@example.com',
    phone: '303-555-0100',
  },
  selectedAgentId: 'cccccccccccccccccccccccc',
  selectedAgentName: 'Selected Agent',
  selectionSource: 'manual',
  fubUserId: 71,
  existingPersonId: null,
  intakeFields: { referrioLookingInZip: '80014' },
  note: {
    key: 'referrio-aha-intake:aaaaaaaaaaaaaaaaaaaaaaaa',
    label: 'Referrio AHA intake summary',
    body: 'Fixture note',
  },
};

function createRepository(): MockFubAttemptRepository & {
  current: () => MockFubSendAttemptRecord | null;
} {
  let attempt: MockFubSendAttemptRecord | null = null;
  const clone = (value: MockFubSendAttemptRecord): MockFubSendAttemptRecord => ({
    ...value,
    steps: value.steps.map((step) => ({ ...step })),
  });
  return {
    current: () => attempt,
    async getOrCreate(input) {
      if (attempt) return clone(attempt);
      attempt = {
        _id: 'dddddddddddddddddddddddd' as never,
        fixtureRunId: input.fixtureRunId,
        referralId: input.referralId as never,
        approvalKey: input.approvalKey,
        actorId: input.actorId as never,
        customerName: input.customer.name,
        earlyRoute: input.earlyRoute,
        selectedAgentId: input.selectedAgentId as never,
        selectedAgentName: input.selectedAgentName,
        selectionSource: input.selectionSource,
        fubUserId: input.fubUserId,
        personId: input.existingPersonId,
        status: 'pending',
        steps: createMockFubSteps(input.fixtureRunId, input.referralId, Boolean(input.startAuditPlaybook)),
        approvedAt: new Date('2026-11-20T04:00:00.000Z'),
        completedAt: null,
      };
      return clone(attempt);
    },
    async save(next) {
      attempt = clone(next);
      return clone(attempt);
    },
    async claimStep(attemptId, stepName, at) {
      if (!attempt || String(attempt._id) !== attemptId) return null;
      const step = attempt.steps.find((candidate) => candidate.name === stepName);
      if (!step || (step.status !== 'pending' && step.status !== 'failed')) return null;
      step.status = 'running';
      step.attempts += 1;
      step.startedAt = at;
      step.errorCode = null;
      step.errorMessage = null;
      attempt.status = 'running';
      return clone(attempt);
    },
    async markStaleRunningAmbiguous(attemptId, startedBefore, at) {
      if (!attempt || String(attempt._id) !== attemptId || attempt.status !== 'running') {
        return null;
      }
      const step = attempt.steps.find(
        (candidate) =>
          candidate.status === 'running' &&
          candidate.startedAt !== null &&
          candidate.startedAt <= startedBefore,
      );
      if (!step) return null;
      step.status = 'ambiguous';
      step.completedAt = at;
      step.errorCode = 'stale_running_outcome';
      step.errorMessage = 'Blind resend is blocked.';
      attempt.status = 'ambiguous';
      return clone(attempt);
    },
  };
}

function successfulClient(
  overrides: Partial<MockFubClient> = {},
): MockFubClient {
  return {
    resolveCustomer: jest.fn(async () => ({ personId: 501, created: true })),
    assignAgent: jest.fn(async () => ({ previousUserId: 44, assignedUserId: 71 })),
    populateFields: jest.fn(async () => ({ populated: ['referrioLookingInZip'], preserved: [] })),
    addNote: jest.fn(async () => ({ created: true })),
    startAuditPlaybook: jest.fn(async () => ({ automationId: 70, enrollmentId: 100, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'Running', alreadyStarted: false })),
    ...overrides,
  };
}

describe('mock FUB approval orchestrator', () => {
  it('preserves an existing AHA owner and defers reengagement until the MC is known', async () => {
    const repository = createRepository();
    const client = successfulClient({
      assignAgent: jest.fn(async () => ({ previousUserId: 99, assignedUserId: 99, assignmentPreserved: true })),
    });
    const result = await runMockFubApproval({
      ...approval, earlyRoute: 'AHA', fubUserId: 2, selectedAgentId: null, selectedAgentName: '',
      existingPersonId: 501, allowReengagement: true, customFields: { customMCFirst: 'Morgan' },
    }, { repository, client });
    expect(result.status).toBe('success');
    expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ earlyRoute: 'AHA', preserveExistingAssignment: true }));
    expect(client.populateFields).toHaveBeenCalledWith(expect.objectContaining({ earlyRoute: 'AHA', expectedOwnerId: 99, fields: {} }));
    expect(client.addNote).not.toHaveBeenCalled();
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    expect(result.steps.find(step => step.name === 'add_note')).toMatchObject({ status: 'skipped', result: { reason: 'awaiting_mc' } });
  });

  it.each([null, 501])('sends only the reengagement note for an existing assigned contact (link %s)', async (existingPersonId) => {
    const repository = createRepository();
    const note = { key: 'reengagement', label: 'Reengaged with AFC', body: 'Personalized MC contact details' };
    const client = successfulClient({
      resolveCustomer: jest.fn(async () => ({ personId: 501, created: false })),
      assignAgent: jest.fn(async () => ({ previousUserId: 99, assignedUserId: 99, assignmentPreserved: true })),
    });
    const input = {
      ...approval,
      existingPersonId,
      allowReengagement: true,
      startAuditPlaybook: true,
      reengagementNote: note,
      mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    };
    const result = await runMockFubApproval(input, { repository, client });
    expect(result.status).toBe('success');
    expect(result.steps.find(step => step.name === 'populate_fields')?.status).toBe('skipped');
    expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ preserveExistingAssignment: true }));
    expect(client.populateFields).not.toHaveBeenCalled();
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    expect(client.addNote).toHaveBeenCalledWith(expect.objectContaining({ personId: 501, note }));
    await runMockFubApproval(input, { repository, client });
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });

  it.each([null, 501])('updates MC fields on reengagement without sending intake fields or restarting automations (link %s)', async existingPersonId => {
    const repository = createRepository();
    const customFields = { customMCFirst: 'Morgan', customMCEmail: 'mc@example.test' };
    const note = { key: 'reengagement', label: 'Reengaged with AFC', body: 'Current MC details' };
    const client = successfulClient({
      resolveCustomer: jest.fn(async () => ({ personId: 501, created: false })),
      assignAgent: jest.fn(async () => ({ previousUserId: 99, assignedUserId: 99, assignmentPreserved: true })),
    });
    const input = { ...approval, existingPersonId, customFields, allowReengagement: true, startAuditPlaybook: true, reengagementNote: note };

    const result = await runMockFubApproval(input, { repository, client });
    expect(result.status).toBe('success');
    expect(client.populateFields).toHaveBeenCalledWith({
      personId: 501, fields: {}, customFields, operationKey: expect.any(String),
    });
    expect(result.steps.find(step => step.name === 'populate_fields')?.status).toBe('succeeded');
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
    expect(client.addNote).toHaveBeenCalledWith(expect.objectContaining({ note }));

    await runMockFubApproval(input, { repository, client });
    expect(client.populateFields).toHaveBeenCalledTimes(1);
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });

  it.each([null, 501])('passes custom fields for new and linked ordinary handoffs (%s)', async existingPersonId => {
    const client = successfulClient();
    const customFields = { customMCEmail: 'mc@example.test', customOOSEmail: 'agent@example.test' };
    const result = await runMockFubApproval({ ...approval, existingPersonId, customFields }, { repository: createRepository(), client });
    expect(result.status).toBe('success');
    expect(client.populateFields).toHaveBeenCalledWith(expect.objectContaining({ fields: approval.intakeFields, customFields }));
    if (existingPersonId) expect(client.resolveCustomer).not.toHaveBeenCalled();
    else expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
  });

  it('retries a rejected custom-field update without repeating assignment or a completed send', async () => {
    const repository = createRepository();
    const customFields = { customMCFirst: 'Morgan' };
    const populateFields = jest.fn()
      .mockRejectedValueOnce(new MockFubOperationError('definitive', 'fub_custom_fields_unconfirmed', 'Custom fields were not confirmed'))
      .mockResolvedValue({ populated: ['customMCFirst'], preserved: [], customFields });
    const client = successfulClient({ populateFields });
    const input = { ...approval, customFields };

    expect((await runMockFubApproval(input, { repository, client })).status).toBe('partial_failure');
    expect(client.addNote).not.toHaveBeenCalled();
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    await runMockFubApproval(input, { repository, client });
    expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
    expect(populateFields).toHaveBeenCalledTimes(2);
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });

  it('starts the AHA audit playbook after all three notes and does not repeat a completed send', async () => {
    const repository = createRepository();
    const client = successfulClient();
    const input = {
      ...approval, startAuditPlaybook: true,
      mortgageConsultantNote: { key: 'mc', label: 'MC', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Summary', body: 'Visible notes' },
    };
    const result = await runMockFubApproval(input, { repository, client });
    expect(result.status).toBe('success');
    expect(result.steps.at(-1)).toMatchObject({ name: 'start_automation', status: 'succeeded', result: { automationId: 70, enrollmentId: 100 } });
    const notes = client.addNote as jest.Mock;
    const start = client.startAuditPlaybook as jest.Mock;
    expect(start.mock.invocationCallOrder[0]).toBeGreaterThan(notes.mock.invocationCallOrder[2]);
    await runMockFubApproval(input, { repository, client });
    expect(start).toHaveBeenCalledTimes(1);
    expect(notes).toHaveBeenCalledTimes(3);
  });

  it.each(['definitive', 'ambiguous'] as const)('handles a %s audit start failure without repeating earlier handoff work', async certainty => {
    const repository = createRepository();
    const client = successfulClient();
    const start = client.startAuditPlaybook as jest.Mock;
    start.mockRejectedValueOnce(new MockFubOperationError(certainty, 'automation_error', 'Start unavailable'));
    const input = { ...approval, startAuditPlaybook: true };
    const first = await runMockFubApproval(input, { repository, client });
    expect(first.status).toBe(certainty === 'definitive' ? 'partial_failure' : 'ambiguous');
    const retry = await runMockFubApproval(input, { repository, client });
    expect(retry.status).toBe(certainty === 'definitive' ? 'success' : 'ambiguous');
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
    expect(client.populateFields).toHaveBeenCalledTimes(1);
    expect(client.addNote).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(certainty === 'definitive' ? 2 : 1);
  });

  it('does not start an automation for OOS or retroactively start one for an old completed send', async () => {
    const repository = createRepository();
    const client = successfulClient();
    await runMockFubApproval({ ...approval, startAuditPlaybook: false }, { repository, client });
    await runMockFubApproval({ ...approval, startAuditPlaybook: true }, { repository, client });
    expect(client.startAuditPlaybook).not.toHaveBeenCalled();
  });

  it('preserves new-contact and OOS assignment behavior', async () => {
    for (const input of [{ ...approval, allowReengagement: true }, { ...approval, existingPersonId: 501, allowReengagement: false }]) {
      const client = successfulClient();
      expect((await runMockFubApproval(input, { repository: createRepository(), client })).status).toBe('success');
      expect(client.assignAgent).toHaveBeenCalledWith(expect.not.objectContaining({ preserveExistingAssignment: true }));
      expect(client.populateFields).toHaveBeenCalledTimes(1);
      expect(client.addNote).toHaveBeenCalledWith(expect.objectContaining({ note: approval.note }));
    }
  });

  it('retries only a definitively rejected reengagement note and blocks uncertain retries', async () => {
    for (const certainty of ['definitive', 'ambiguous'] as const) {
      const repository = createRepository();
      const addNote = jest.fn().mockRejectedValueOnce(new MockFubOperationError(certainty, 'note_error', 'Note unavailable')).mockResolvedValue({ created: true });
      const client = successfulClient({ addNote, assignAgent: jest.fn(async () => ({ previousUserId: 99, assignedUserId: 99, assignmentPreserved: true })) });
      const input = { ...approval, existingPersonId: 501, allowReengagement: true, reengagementNote: { key: 'reengagement', label: 'Reengaged', body: 'Details' } };
      await runMockFubApproval(input, { repository, client });
      const retry = await runMockFubApproval(input, { repository, client });
      expect(retry.status).toBe(certainty === 'definitive' ? 'success' : 'ambiguous');
      expect(client.assignAgent).toHaveBeenCalledTimes(1);
      expect(client.populateFields).not.toHaveBeenCalled();
      expect(addNote).toHaveBeenCalledTimes(certainty === 'definitive' ? 2 : 1);
    }
  });
  it.each([null, 501])('sends AFC on creation and preserves existing linked customer sources (%s)', async (existingPersonId) => {
    const repository = createRepository();
    const client = successfulClient();
    const input = { ...approval, existingPersonId, leadSource: 'AFC' as const };
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    if (existingPersonId) expect(client.resolveCustomer).not.toHaveBeenCalled();
    else expect(client.resolveCustomer).toHaveBeenCalledWith(expect.objectContaining({ leadSource: 'AFC' }));
    expect(client.assignAgent).toHaveBeenCalledWith(expect.not.objectContaining({ leadSource: 'AFC' }));
  });
  it('retries only the separate consultant note after a definitive failure', async () => {
    const repository = createRepository();
    const note = { key: 'consultant', label: 'Mortgage consultant', body: 'Consultant contact details' };
    const addNote = jest.fn()
      .mockResolvedValueOnce({ created: true })
      .mockRejectedValueOnce(new MockFubOperationError('definitive', 'rejected', 'Note rejected'))
      .mockResolvedValueOnce({ created: true });
    const client = successfulClient({ addNote });
    const input = { ...approval, mortgageConsultantNote: note, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'] };
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('partial_failure');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    expect(addNote.mock.calls.map(([call]) => call.note.key)).toEqual([approval.note.key, note.key, note.key]);
    expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'] }));
    expect(addNote.mock.calls[1][0].operationKey).toBe(addNote.mock.calls[2][0].operationKey);
    expect(addNote.mock.calls[0][0].operationKey).not.toBe(addNote.mock.calls[1][0].operationKey);
  });

  it('blocks resending either note when the consultant note outcome is uncertain', async () => {
    const repository = createRepository();
    const addNote = jest.fn().mockResolvedValueOnce({ created: true })
      .mockRejectedValueOnce(new MockFubOperationError('ambiguous', 'timeout', 'Unknown note result'));
    const client = successfulClient({ addNote });
    const input = { ...approval, mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' } };
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect(addNote).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])('sends intake, consultant, then summary for a normal handoff (OOS %s)', async (oos) => {
    const repository = createRepository();
    const client = successfulClient();
    const input = {
      ...approval,
      allowReengagement: !oos,
      mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    };

    const result = await runMockFubApproval(input, { repository, client });
    expect(result.status).toBe('success');
    expect((client.addNote as jest.Mock).mock.calls.map(([call]) => call.note.key))
      .toEqual([approval.note.key, 'mc', 'summary']);
    expect(result.steps.find(step => step.name === 'add_note')?.result).toMatchObject({
      intakeNoteComplete: true,
      mortgageConsultantNoteComplete: true,
      referralNotesSummaryComplete: true,
    });
    await runMockFubApproval(input, { repository, client });
    expect(client.addNote).toHaveBeenCalledTimes(3);
  });

  it('retries only a definitively rejected summary using the same operation key', async () => {
    const repository = createRepository();
    const addNote = jest.fn()
      .mockResolvedValueOnce({ created: true })
      .mockResolvedValueOnce({ created: true })
      .mockRejectedValueOnce(new MockFubOperationError('definitive', 'rejected', 'Summary rejected'))
      .mockResolvedValueOnce({ created: true });
    const client = successfulClient({ addNote });
    const input = {
      ...approval,
      mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    };

    expect((await runMockFubApproval(input, { repository, client })).status).toBe('partial_failure');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    expect(addNote.mock.calls.map(([call]) => call.note.key))
      .toEqual([approval.note.key, 'mc', 'summary', 'summary']);
    expect(addNote.mock.calls[2][0].operationKey).toBe(addNote.mock.calls[3][0].operationKey);
    expect(new Set(addNote.mock.calls.map(([call]) => call.operationKey)).size).toBe(3);
  });

  it('blocks all further sends when the summary outcome is uncertain', async () => {
    const repository = createRepository();
    const addNote = jest.fn()
      .mockResolvedValueOnce({ created: true })
      .mockResolvedValueOnce({ created: true })
      .mockRejectedValueOnce(new MockFubOperationError('ambiguous', 'timeout', 'Unknown summary result'));
    const client = successfulClient({ addNote });
    const input = {
      ...approval,
      mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    };

    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect(addNote).toHaveBeenCalledTimes(3);
  });

  it('stops before the summary when saving the consultant receipt fails', async () => {
    const repository = createRepository();
    const save = repository.save.bind(repository);
    let rejectReceipt = true;
    repository.save = jest.fn(async attempt => {
      const noteStep = attempt.steps.find(step => step.name === 'add_note');
      if (rejectReceipt && noteStep?.status === 'running' && noteStep.result?.mortgageConsultantNoteComplete) {
        rejectReceipt = false;
        throw new Error('Receipt save unavailable');
      }
      return save(attempt);
    });
    const client = successfulClient();
    const input = {
      ...approval,
      mortgageConsultantNote: { key: 'mc', label: 'Mortgage consultant', body: 'Details' },
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    };

    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('ambiguous');
    expect((client.addNote as jest.Mock).mock.calls.map(([call]) => call.note.key))
      .toEqual([approval.note.key, 'mc']);
  });

  it('keeps the summary after intake when a consultant note is unavailable', async () => {
    const client = successfulClient();
    const result = await runMockFubApproval({
      ...approval,
      referralNotesSummary: { key: 'summary', label: 'Referrio notes summary', body: 'Visible notes' },
    }, { repository: createRepository(), client });

    expect(result.status).toBe('success');
    expect((client.addNote as jest.Mock).mock.calls.map(([call]) => call.note.key))
      .toEqual([approval.note.key, 'summary']);
  });
  it('includes the OOS tag in the journaled assignment and does not repeat it on retry', async () => {
    const repository = createRepository();
    const client = successfulClient();
    const input = { ...approval, tags: ['OOS Referral'] };
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    expect((await runMockFubApproval(input, { repository, client })).status).toBe('success');
    expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: approval.fubUserId, tags: ['OOS Referral'] }));
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
  });

  it('does not duplicate completed operations on repeated approval', async () => {
    const repository = createRepository();
    const client = successfulClient();

    const first = await runMockFubApproval(approval, { repository, client });
    const second = await runMockFubApproval(approval, { repository, client });

    expect(first.status).toBe('success');
    expect(second.status).toBe('success');
    expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });

  it('returns the in-flight attempt instead of duplicating a double-click', async () => {
    const repository = createRepository();
    let release: (() => void) | null = null;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = successfulClient({
      resolveCustomer: jest.fn(async () => {
        await waiting;
        return { personId: 501, created: true };
      }),
    });

    const firstPromise = runMockFubApproval(approval, { repository, client });
    await Promise.resolve();
    await Promise.resolve();
    const duplicate = await runMockFubApproval(
      approval,
      { repository, client },
    );
    release?.();
    await firstPromise;

    expect(duplicate.status).toBe('running');
    expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
  });

  it('does not execute a request that loses an approval-context race', async () => {
    const repository = createRepository();
    await repository.getOrCreate(approval);
    const client = successfulClient();

    await expect(
      runMockFubApproval(
        { ...approval, selectedAgentId: 'eeeeeeeeeeeeeeeeeeeeeeee' },
        { repository, client },
      ),
    ).rejects.toThrow('stored approval no longer matches');
    expect(client.resolveCustomer).not.toHaveBeenCalled();
  });

  it('marks a timeout ambiguous and refuses a blind resend', async () => {
    const repository = createRepository();
    const client = successfulClient({
      assignAgent: jest.fn(async () => {
        throw new MockFubOperationError('ambiguous', 'timeout', 'Assignment timed out');
      }),
    });

    const first = await runMockFubApproval(approval, { repository, client });
    const second = await runMockFubApproval(approval, { repository, client });

    expect(first.status).toBe('ambiguous');
    expect(second.status).toBe('ambiguous');
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
    expect(client.populateFields).not.toHaveBeenCalled();
  });

  it('marks an abandoned running step ambiguous instead of resending it', async () => {
    const repository = createRepository();
    await repository.getOrCreate(approval);
    const attempt = repository.current();
    if (!attempt) throw new Error('Expected fixture attempt');
    attempt.status = 'running';
    attempt.steps[0].status = 'running';
    attempt.steps[0].startedAt = new Date('2026-11-20T03:58:00.000Z');
    const client = successfulClient();

    const result = await runMockFubApproval(approval, {
      repository,
      client,
      now: () => new Date('2026-11-20T04:00:00.000Z'),
    });

    expect(result.status).toBe('ambiguous');
    expect(client.resolveCustomer).not.toHaveBeenCalled();
  });

  it('recovers a known partial failure by retrying only the failed step', async () => {
    const repository = createRepository();
    const populateFields = jest
      .fn()
      .mockRejectedValueOnce(
        new MockFubOperationError('definitive', 'validation', 'Mapped field rejected'),
      )
      .mockResolvedValueOnce({ populated: ['referrioLookingInZip'], preserved: [] });
    const client = successfulClient({ populateFields });

    const first = await runMockFubApproval(approval, { repository, client });
    const recovered = await runMockFubApproval(approval, { repository, client });

    expect(first.status).toBe('partial_failure');
    expect(recovered.status).toBe('success');
    expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
    expect(populateFields).toHaveBeenCalledTimes(2);
    expect(client.addNote).toHaveBeenCalledTimes(1);
  });
});
