/** @jest-environment node */
import { confirmedHandoff, readConfirmedHandoffs } from '@/lib/server/fub-confirmed-handoffs';
import { timingStatus, type FirstCallRow } from '@/lib/intelligence/first-call-timing';
import { FubSendAttempt } from '@/models/mock-fub';

jest.mock('@/models/mock-fub', () => ({ FubSendAttempt: { find: jest.fn() } }));

const at = new Date('2026-11-25T15:00:00Z');
const step = { name: 'assign_agent', status: 'succeeded', completedAt: at, result: { assignedUserId: 2, previousUserId: 2 } };
const attempt = { personId: 1, fubUserId: 2, steps: [step] };
test('a pre-existing owner does not restart the clock; a creation or genuine reassignment does', () => {
  expect(confirmedHandoff({ ...attempt, steps: [{ ...step, result: { assignedUserId: 2, previousUserId: 2, assignmentPreserved: true } }] })).toBeNull();
  expect(confirmedHandoff(attempt)).toBeNull();
  expect(confirmedHandoff({ ...attempt, steps: [{ ...step, result: { assignedUserId: 2, previousUserId: 3 } }] })?.at).toBe(at.toISOString());
  expect(confirmedHandoff({ ...attempt, steps: [step, { name:'resolve_customer', status:'succeeded', result:{ created:true, personId:1 } }] })?.at).toBe(at.toISOString());
  expect(confirmedHandoff({ ...attempt, steps: [{ ...step, status:'failed' }] })).toBeNull();
});
const creation = { name: 'resolve_customer', status: 'succeeded', result: { created: true, personId: 1 } };
const temporary = { ...attempt, earlyRoute: 'AHA' as const, steps: [creation, step] };
const transfer = { userId: 71, beganAt: new Date('2026-12-10T12:00:00Z'), at: new Date('2026-12-10T12:00:02Z') };
const transferred = { ...temporary, contactUpdate: { transfer } };

test('temporary AHA ownership and field updates do not start or restart the first-call clock', () => {
  expect(confirmedHandoff(temporary)).toBeNull();
  expect(confirmedHandoff({ ...temporary, contactUpdate: {} })).toBeNull();
  const laterUpdate = { ...transferred, contactUpdate: { transfer, at: new Date('2026-12-12T12:00:02Z') } };
  expect(confirmedHandoff(laterUpdate)).toEqual({
    personId: 1, agentId: 71, beganAt: transfer.beganAt.toISOString(), at: transfer.at.toISOString(),
  });
});

test('a transfer needs proof of a newly created customer, temporary ownership and a real final agent', () => {
  const preserved = { ...step, result: { ...step.result, assignmentPreserved: true } };
  const reassigned = { ...step, result: { assignedUserId: 2, previousUserId: 10 } };
  expect(confirmedHandoff({ ...transferred, steps: [creation, preserved] })).toBeNull();
  expect(confirmedHandoff({ ...transferred, steps: [reassigned] })).toBeNull();
  expect(confirmedHandoff({ ...transferred, steps: [{ ...creation, result: { created: false, personId: 1 } }, reassigned] })).toBeNull();
  expect(confirmedHandoff({ ...transferred, personId: 99 })).toBeNull();
  expect(confirmedHandoff({ ...transferred, fubUserId: 3, steps: [creation, { ...step, result: { assignedUserId: 3 } }] })).toBeNull();
  for (const invalid of [{ userId: 2 }, { userId: 0 }, { at: new Date(NaN) }, { at }]) {
    expect(confirmedHandoff({ ...temporary, contactUpdate: { transfer: { ...transfer, ...invalid } } })).toBeNull();
  }
});

test.each(['AGIT', 'AHA_OOS'] as const)('%s keeps the original coordinator assignment clock after adding details', earlyRoute => {
  const assignment = { ...step, result: { assignedUserId: 3, previousUserId: null } };
  const updated = { ...attempt, earlyRoute, fubUserId: 3, steps: [creation, assignment], contactUpdate: { transfer: undefined } };
  expect(confirmedHandoff(updated)).toEqual({ personId: 1, agentId: 3, at: at.toISOString(), beganAt: at.toISOString() });
});

test('the report finds transfers in the window even if temporary ownership began weeks earlier', async () => {
  const end = new Date('2026-12-13T12:00:00Z');
  const window = { $gte: new Date('2026-12-06T12:00:00Z'), $lte: end };
  const select = jest.fn().mockReturnValue({ limit: () => ({ lean: async () => [transferred] }) });
  (FubSendAttempt.find as jest.Mock).mockReturnValue({ select });
  await expect(readConfirmedHandoffs(7, end.toISOString())).resolves.toEqual([
    { personId: 1, agentId: 71, beganAt: transfer.beganAt.toISOString(), at: transfer.at.toISOString() },
  ]);
  expect(FubSendAttempt.find).toHaveBeenCalledWith({
    fixtureRunId: 'aha-production',
    $or: [
      { earlyRoute: { $ne: 'AHA' }, steps: { $elemMatch: { name: 'assign_agent', status: 'succeeded', completedAt: window } } },
      { earlyRoute: 'AHA', 'contactUpdate.transfer.at': window },
    ],
  });
  expect(select).toHaveBeenCalledWith(expect.stringContaining('earlyRoute contactUpdate.transfer'));
});

const row: FirstCallRow = { personId: 1, customer: 'Test', agentId: 2, agentName: 'Agent', assignedAt: at.toISOString(), source:'observed', endedAt:null, callId:null, callAt:null, liveConnection:false };
const deadline = '2026-11-25T15:10:00Z';
test('uses the inclusive ten-minute boundary and keeps partial windows separate', () => {
  expect(timingStatus(row,'2026-11-25T15:09:59Z')).toBe('Within first 10 min');
  expect(timingStatus(row,deadline)).toBe('No call recorded within 10 min');
  expect(timingStatus({ ...row,callAt:deadline },deadline)).toBe('Called within 10 min');
  expect(timingStatus({ ...row,endedAt:'2026-11-25T15:05:00Z' },deadline)).toBe('Assignment ended before 10 min');
  expect(timingStatus({ ...row,liveConnection:true },deadline)).toBe('Live connection');
});
