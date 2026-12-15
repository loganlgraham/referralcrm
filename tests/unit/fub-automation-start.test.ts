/** @jest-environment node */
import { FUB_NEW_LEAD_AUDIT_PLAYBOOK } from '@/lib/fub/automations';
import { MockFubOperationError } from '@/lib/fub/mock-fub-orchestrator';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { logReferralActivity } from '@/lib/server/activities';
import { ensureFubAuditPlaybook, startReservedFubAutomation } from '@/lib/server/fub-automation-start';
import { readFubAutomations, startFubAutomation } from '@/lib/server/live-fub-handoff';
import { FubAutomationStart } from '@/models/fub-automation-start';

jest.mock('@/lib/server/live-fub-handoff', () => ({ readFubAutomations: jest.fn(), startFubAutomation: jest.fn() }));
jest.mock('@/models/fub-automation-start', () => ({ FubAutomationStart: { create: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn() } }));
jest.mock('@/lib/server/activities', () => ({ logReferralActivity: jest.fn() }));

const input = { personId: 123, referralId: '507f1f77bcf86cd799439011', actorId: '507f1f77bcf86cd799439012' };
const choice = { id: 70, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, previousId: 84 };
const enrollment = { id: 91, automationId: 70, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'running' };
const reservedInput = { ...input, accountId: VERIFIED_FUB_ACCOUNT_ID, automationId: 70, previousId: 84 };
const reservationKey = `${VERIFIED_FUB_ACCOUNT_ID}:123:70:84`;

beforeEach(() => {
  jest.resetAllMocks();
  (readFubAutomations as jest.Mock).mockResolvedValue({ personId: 123, enrollments: [], choices: [choice] });
  (startFubAutomation as jest.Mock).mockResolvedValue({ personId: 123, enrollment });
});

it('resolves the exact title and reserves the fresh catalog start across all referrals', async () => {
  await expect(ensureFubAuditPlaybook(input)).resolves.toEqual({
    automationId: 70, enrollmentId: 91, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'running', alreadyStarted: false,
  });
  expect(readFubAutomations).toHaveBeenCalledWith(123, true);
  expect(FubAutomationStart.create).toHaveBeenCalledWith({
    _id: reservationKey, referralId: input.referralId, actorId: input.actorId,
  });
  expect(startFubAutomation).toHaveBeenCalledWith(123, 70, 84);
  expect(FubAutomationStart.updateOne).toHaveBeenCalledWith({ _id: reservationKey }, { $set: { enrollmentId: 91 } });
  expect(logReferralActivity).toHaveBeenCalledWith(expect.objectContaining({ actorId: input.actorId, referralId: input.referralId }));
  expect((FubAutomationStart.create as jest.Mock).mock.invocationCallOrder[0])
    .toBeLessThan((startFubAutomation as jest.Mock).mock.invocationCallOrder[0]);
});

it('records the owner who authorized automation but attributes automatic activity to the system', async () => {
  await ensureFubAuditPlaybook({ ...input, activityRole: 'system' });
  expect(FubAutomationStart.create).toHaveBeenCalledWith(expect.objectContaining({ actorId: input.actorId }));
  expect(logReferralActivity).toHaveBeenCalledWith(expect.objectContaining({ actorRole: 'system', actorId: undefined }));
});

it.each(['running', 'paused', 'completed', 'stopped', 'canceled'])('preserves an existing %s enrollment without restarting', async status => {
  (readFubAutomations as jest.Mock).mockResolvedValue({ personId: 123, enrollments: [{ ...enrollment, status }], choices: [choice] });
  await expect(ensureFubAuditPlaybook(input)).resolves.toMatchObject({ enrollmentId: 91, status, alreadyStarted: true });
  expect(startFubAutomation).not.toHaveBeenCalled();
  expect(FubAutomationStart.create).not.toHaveBeenCalled();
});

it('uses the latest confirmed enrollment of the same automation even without a catalog start option', async () => {
  (readFubAutomations as jest.Mock).mockResolvedValue({
    personId: 123, enrollments: [{ ...enrollment, id: 88, status: 'completed' }, { ...enrollment, status: 'paused' }], choices: [],
  });
  await expect(ensureFubAuditPlaybook(input)).resolves.toMatchObject({ enrollmentId: 91, status: 'paused', alreadyStarted: true });
  expect(startFubAutomation).not.toHaveBeenCalled();
});

it('preserves same-ID enrollment history when its historical name differs from the current playbook title', async () => {
  (readFubAutomations as jest.Mock).mockResolvedValue({
    personId: 123,
    enrollments: [{ ...enrollment, name: 'Earlier audit playbook name', status: 'Completed' }],
    choices: [choice],
  });
  await expect(ensureFubAuditPlaybook(input)).resolves.toMatchObject({
    automationId: 70, enrollmentId: 91, name: 'Earlier audit playbook name', status: 'Completed', alreadyStarted: true,
  });
  expect(startFubAutomation).not.toHaveBeenCalled();
  expect(FubAutomationStart.create).not.toHaveBeenCalled();
});

it.each([
  { personId: 123, enrollments: [], choices: [{ ...choice, name: '2.0 Playbook: Qualify' }] },
  { personId: 123, enrollments: [], choices: [choice, { ...choice, id: 71 }] },
  { personId: 123, enrollments: [enrollment], choices: [{ ...choice, id: 71 }] },
  { personId: 123, enrollments: [], choices: [choice, { ...choice, previousId: 99 }] },
  { personId: 123, enrollments: [], choices: [{ ...choice, previousId: -1 }] },
  { personId: 123, enrollments: [], choices: [{ ...choice, id: 0 }] },
  { personId: 123, enrollments: [{ ...enrollment, id: 0 }], choices: [] },
  { personId: 456, enrollments: [], choices: [choice] },
  { personId: 123, choices: [choice] },
])('blocks an unavailable, ambiguous, or unverified catalog before reserving: %j', async list => {
  (readFubAutomations as jest.Mock).mockResolvedValue(list);
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'definitive', code: 'fub_audit_playbook_unavailable' });
  expect(startFubAutomation).not.toHaveBeenCalled();
  expect(FubAutomationStart.create).not.toHaveBeenCalled();
});

it('makes catalog access failures retryable without a start reservation', async () => {
  (readFubAutomations as jest.Mock).mockRejectedValue(new MockFubOperationError('ambiguous', 'read_failed', 'Unavailable'));
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'definitive', code: 'fub_audit_playbook_unavailable' });
  expect(startFubAutomation).not.toHaveBeenCalled();
  expect(FubAutomationStart.create).not.toHaveBeenCalled();
});

it('shares reservations between automatic and manual starts racing on the same customer', async () => {
  (FubAutomationStart.create as jest.Mock).mockResolvedValueOnce({}).mockRejectedValueOnce({ code: 11000 });
  const results = await Promise.allSettled([
    ensureFubAuditPlaybook(input),
    startReservedFubAutomation({ ...reservedInput, referralId: '507f1f77bcf86cd799439013' }),
  ]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  const rejected = results.find(result => result.status === 'rejected');
  expect(rejected).toMatchObject({ reason: { certainty: 'ambiguous', status: 409, code: 'fub_automation_start_reserved' } });
  expect(startFubAutomation).toHaveBeenCalledTimes(1);
});

it('does not start again when a retry can see the confirmed enrollment', async () => {
  await ensureFubAuditPlaybook(input);
  (readFubAutomations as jest.Mock).mockResolvedValue({ personId: 123, enrollments: [enrollment], choices: [] });
  await expect(ensureFubAuditPlaybook(input)).resolves.toMatchObject({ alreadyStarted: true });
  expect(startFubAutomation).toHaveBeenCalledTimes(1);
});

it('retains an uncertain reservation so a retry cannot duplicate an unconfirmed start', async () => {
  (FubAutomationStart.create as jest.Mock).mockResolvedValueOnce({}).mockRejectedValueOnce({ code: 11000 });
  (startFubAutomation as jest.Mock).mockRejectedValueOnce(new Error('timeout'));
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'ambiguous', code: 'fub_automation_start_unconfirmed' });
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'ambiguous', code: 'fub_automation_start_reserved' });
  expect(FubAutomationStart.deleteOne).not.toHaveBeenCalled();
  expect(startFubAutomation).toHaveBeenCalledTimes(1);
});

it('releases only a definitively refused start so it can be retried', async () => {
  (startFubAutomation as jest.Mock).mockRejectedValueOnce(new MockFubOperationError('definitive', 'ineligible', 'Ineligible', 409));
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'definitive', status: 409 });
  expect(FubAutomationStart.deleteOne).toHaveBeenCalledWith({ _id: reservationKey });
  await expect(ensureFubAuditPlaybook(input)).resolves.toMatchObject({ alreadyStarted: false });
});

it.each([
  { personId: 456, enrollment },
  { personId: 123, enrollment: { ...enrollment, automationId: 71 } },
  { personId: 123, enrollment: { ...enrollment, id: -1 } },
  { personId: 123, enrollment: { ...enrollment, id: 1.5 } },
  { personId: 123, enrollment: null },
  null,
])('retains the reservation on invalid start confirmation: %j', async response => {
  (startFubAutomation as jest.Mock).mockResolvedValue(response);
  await expect(ensureFubAuditPlaybook(input)).rejects.toMatchObject({ certainty: 'ambiguous', code: 'fub_automation_start_unconfirmed' });
  expect(FubAutomationStart.deleteOne).not.toHaveBeenCalled();
  expect(logReferralActivity).not.toHaveBeenCalled();
});

it('keeps a confirmed result when local audit persistence fails', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    (FubAutomationStart.updateOne as jest.Mock).mockRejectedValue(new Error('unavailable'));
    await expect(startReservedFubAutomation(reservedInput)).resolves.toMatchObject({ enrollment, auditIncomplete: true });
    expect(FubAutomationStart.deleteOne).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
