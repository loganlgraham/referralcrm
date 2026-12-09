import type { NextRequest } from 'next/server';

import { PATCH } from '@/app/api/admin/tasks/[id]/route';
import { requireAdmin } from '@/lib/auth';
import { getEffectiveDueDate } from '@/lib/admin-task-timeliness';
import { connectMongo } from '@/lib/mongoose';
import { AdminTask, getEffectiveDueDate as taskEffectiveDueDate } from '@/models/admin-task';

jest.mock('next/server', () => {
  class MockNextResponse {
    status: number;
    body: unknown;

    constructor(body: unknown, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
    }

    static json(body: unknown, init?: { status?: number }) {
      return new MockNextResponse(body, init);
    }
  }

  return { NextResponse: MockNextResponse };
});

jest.mock('@/lib/auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/admin-task', () => ({
  AdminTask: { findById: jest.fn(), findOneAndUpdate: jest.fn() },
  getEffectiveDueDate: jest.fn(),
}));

const mockedRequireAdmin = jest.mocked(requireAdmin);
const mockedFindById = AdminTask.findById as jest.Mock;
const mockedFindOneAndUpdate = AdminTask.findOneAndUpdate as jest.Mock;
const automaticDueAt = new Date('2026-12-15T15:00:00.000Z');
const editedDueAt = new Date('2026-12-18T15:00:00.000Z');
const baseTask = {
  _id: 'task-1',
  referralId: 'ref-1',
  status: 'open',
  dueAt: automaticDueAt,
};

function mockTask(ruleKey: string | null, updated: Record<string, unknown> = {}) {
  mockedFindById.mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue({ ...baseTask, ruleKey }),
    }),
  });
  mockedFindOneAndUpdate.mockReturnValue({
    lean: jest.fn().mockResolvedValue({ ...baseTask, ruleKey, ...updated }),
  });
}

async function editTask(body: Record<string, unknown>) {
  const request = { json: async () => ({ action: 'edit', ...body }) } as NextRequest;
  return PATCH(request, { params: Promise.resolve({ id: 'task-1' }) });
}

function updatePayload() {
  return mockedFindOneAndUpdate.mock.calls[0][1] as {
    $set: Record<string, unknown>;
    $unset?: Record<string, unknown>;
  };
}

describe('Admin task date edits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedRequireAdmin.mockResolvedValue({ user: { id: 'admin-1', role: 'admin' } } as never);
    jest.mocked(connectMongo).mockResolvedValue(undefined as never);
    jest.mocked(taskEffectiveDueDate).mockImplementation(getEffectiveDueDate);
  });

  it('stores an explicit closing-task date as an override and clears snooze', async () => {
    mockTask('uc_call_confirm_closing', { dueAtOverride: editedDueAt });

    const response = await editTask({ dueAt: editedDueAt.toISOString() });

    expect(response.status).toBe(200);
    expect(updatePayload().$set.dueAtOverride).toEqual(editedDueAt);
    expect(updatePayload().$set).not.toHaveProperty('dueAt');
    expect(updatePayload().$unset).toEqual({ snoozedUntil: '' });
    expect(mockedFindOneAndUpdate.mock.calls[0][0]).toEqual({ _id: 'task-1', status: 'open' });
  });

  it('clears a closing-task override without removing the automatic due date', async () => {
    mockTask('aha_closed_congrats_survey');

    const response = await editTask({ dueAt: null });

    expect(response.status).toBe(200);
    expect(updatePayload().$unset).toEqual({ dueAtOverride: '', snoozedUntil: '' });
    expect(updatePayload().$set).not.toHaveProperty('dueAt');
    expect(updatePayload().$set).not.toHaveProperty('dueAtOverride');
  });

  it.each([null, 'active_lead_check_in_week_1'])('still edits dueAt directly for rule %s', async (ruleKey) => {
    mockTask(ruleKey);

    const response = await editTask({ dueAt: editedDueAt.toISOString() });

    expect(response.status).toBe(200);
    expect(updatePayload().$set.dueAt).toEqual(editedDueAt);
    expect(updatePayload().$set).not.toHaveProperty('dueAtOverride');
    expect(updatePayload().$unset).toEqual({ snoozedUntil: '' });
  });

  it.each([null, 'active_lead_check_in_week_1'])('still clears dueAt for rule %s', async (ruleKey) => {
    mockTask(ruleKey);

    const response = await editTask({ dueAt: null });

    expect(response.status).toBe(200);
    expect(updatePayload().$unset).toEqual({ dueAt: '', snoozedUntil: '' });
    expect(updatePayload().$set).not.toHaveProperty('dueAtOverride');
  });

  it('keeps the atomic open-task guard if a task is completed during the edit', async () => {
    mockTask('uc_call_confirm_closing');
    mockedFindOneAndUpdate.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    mockedFindById.mockReturnValueOnce({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ ruleKey: 'uc_call_confirm_closing' }),
      }),
    }).mockReturnValueOnce({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ ...baseTask, status: 'completed', ruleKey: 'uc_call_confirm_closing' }),
      }),
    });

    const response = await editTask({ dueAt: editedDueAt.toISOString() });

    expect(response.status).toBe(409);
    expect(mockedFindOneAndUpdate.mock.calls[0][0]).toEqual({ _id: 'task-1', status: 'open' });
  });

  it('rejects invalid dates before reading or updating the task', async () => {
    const response = await editTask({ dueAt: 'invalid' });

    expect(response.status).toBe(400);
    expect(mockedFindById).not.toHaveBeenCalled();
    expect(mockedFindOneAndUpdate).not.toHaveBeenCalled();
  });
});
