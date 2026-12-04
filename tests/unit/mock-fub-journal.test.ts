import {
  createMockFubSteps,
  nextRunnableMockFubStep,
  summarizeMockFubSteps,
} from '@/lib/fub/mock-fub-journal';
import type { MockFubStepRecord } from '@/models/mock-fub';

function withStatuses(
  statuses: MockFubStepRecord['status'][],
): MockFubStepRecord[] {
  return createMockFubSteps('run-1', 'ref-1').map((step, index) => ({
    ...step,
    status: statuses[index] ?? step.status,
  }));
}

describe('mock FUB step journal', () => {
  it('creates deterministic operation keys for each independent step', () => {
    const first = createMockFubSteps('run-1', 'ref-1');
    const second = createMockFubSteps('run-1', 'ref-1');

    expect(first.map((step) => step.operationKey)).toEqual(
      second.map((step) => step.operationKey),
    );
    expect(new Set(first.map((step) => step.operationKey)).size).toBe(4);
  });

  it('runs only the first unfinished step and skips completed work on retry', () => {
    const steps = withStatuses(['succeeded', 'failed', 'pending', 'pending']);
    expect(nextRunnableMockFubStep(steps)?.name).toBe('assign_agent');
    expect(summarizeMockFubSteps(steps)).toBe('partial_failure');
  });

  it('blocks every resend after an ambiguous outcome', () => {
    const steps = withStatuses(['succeeded', 'ambiguous', 'pending', 'pending']);
    expect(nextRunnableMockFubStep(steps)).toBeNull();
    expect(summarizeMockFubSteps(steps)).toBe('ambiguous');
  });

  it('reports success only after every step completed', () => {
    expect(
      summarizeMockFubSteps(
        withStatuses(['succeeded', 'succeeded', 'succeeded', 'succeeded']),
      ),
    ).toBe('success');
  });

  it('adds the audit playbook only when requested and requires its completion', () => {
    const steps = createMockFubSteps('run-1', 'ref-1', true);
    expect(steps.map((step) => step.name)).toEqual(['resolve_customer', 'assign_agent', 'populate_fields', 'add_note', 'start_automation']);
    expect(steps[4].operationKey).toBe('run-1:ref-1:start_automation');
    steps.slice(0, 4).forEach((step) => { step.status = 'succeeded'; });
    expect(summarizeMockFubSteps(steps)).toBe('pending');
    expect(nextRunnableMockFubStep(steps)?.name).toBe('start_automation');
    steps[4].status = 'succeeded';
    expect(summarizeMockFubSteps(steps)).toBe('success');
    steps[4].status = 'skipped';
    expect(summarizeMockFubSteps(steps)).toBe('success');
  });

  it('does not report success for incomplete, duplicate, or misordered step sets', () => {
    const steps = withStatuses(['succeeded', 'succeeded', 'succeeded', 'succeeded']);
    expect(summarizeMockFubSteps([])).toBe('pending');
    expect(summarizeMockFubSteps(steps.slice(0, 3))).toBe('pending');
    expect(summarizeMockFubSteps([steps[0], steps[1], steps[2], steps[2]])).toBe('pending');
    expect(summarizeMockFubSteps([steps[1], steps[0], steps[2], steps[3]])).toBe('pending');
    const auditStep = { ...createMockFubSteps('run-1', 'ref-1', true)[4], status: 'succeeded' as const };
    expect(summarizeMockFubSteps([steps[0], steps[1], steps[2], auditStep])).toBe('pending');
  });
});
