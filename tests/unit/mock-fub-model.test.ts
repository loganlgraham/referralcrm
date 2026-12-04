/**
 * @jest-environment node
 */

import { MockFubPerson, MockFubSendAttempt, MOCK_FUB_STEP_NAMES } from '@/models/mock-fub';

describe('mock FUB fixture models', () => {
  it('allows only one send attempt per fixture run and referral', () => {
    expect(MockFubSendAttempt.schema.indexes()).toEqual(
      expect.arrayContaining([
        [{ fixtureRunId: 1, referralId: 1 }, expect.objectContaining({ unique: true })],
      ]),
    );
  });

  it('keeps mock people isolated by fixture run and mock person id', () => {
    expect(MockFubPerson.schema.indexes()).toEqual(
      expect.arrayContaining([
        [{ fixtureRunId: 1, personId: 1 }, expect.objectContaining({ unique: true })],
      ]),
    );
  });

  it('accepts an optional audit step and persists mock enrollments', () => {
    expect(MOCK_FUB_STEP_NAMES).toContain('start_automation');
    const person = new MockFubPerson({
      fixtureRunId: 'run-1', personId: 501, referralId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      automationEnrollments: [{ id: 501, automationId: 1, name: 'Audit playbook', status: 'running' }],
    });
    expect(person.validateSync()).toBeUndefined();
    expect(person.toObject().automationEnrollments).toEqual([{ id: 501, automationId: 1, name: 'Audit playbook', status: 'running' }]);
    expect(new MockFubPerson().toObject().automationEnrollments).toEqual([]);
  });
});
