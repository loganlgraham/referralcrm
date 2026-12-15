/** @jest-environment node */
import { Types } from 'mongoose';

import { sendTransactionalEmail } from '@/lib/email';
import { generateAndReconcileAdminTasks } from '@/lib/server/admin-task-reconciler';
import { checkInboundDuplicate, decideInboundDuplicate, requestAgentChange } from '@/lib/server/inbound-duplicates';
import { createDuplicateNotifications } from '@/lib/server/notifications';
import { Agent } from '@/models/agent';
import { InboundDuplicateReview, type InboundDraft } from '@/models/inbound-duplicate-review';
import { LenderMC } from '@/models/lender';
import { Notification } from '@/models/notification';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/server/inbound-lock', () => ({ acquireInboundLock: async () => jest.fn() }));
jest.mock('@/lib/server/notifications', () => ({ createDuplicateNotifications: jest.fn() }));
jest.mock('@/lib/server/activities', () => ({ logReferralActivity: jest.fn() }));
jest.mock('@/lib/server/admin-task-reconciler', () => ({ generateAndReconcileAdminTasks: jest.fn() }));
jest.mock('@/lib/email', () => ({ sendTransactionalEmail: jest.fn() }));

const originalEnv = process.env;
const mc = { _id: new Types.ObjectId(), name: 'Lee Smith', email: 'lee@example.test' };
const assigned = { _id: new Types.ObjectId(), name: 'Casey Miles', brokerage: 'Homes', phone: '7205550102', email: 'casey@example.test' };
const adminId = String(new Types.ObjectId());
const draft: InboundDraft = {
  _id: new Types.ObjectId(), lender: mc._id, loanFileNumber: '22222222222',
  borrower: { name: 'Jamie Jones', email: 'jamie@example.test', phone: '303-555-0103' },
  clientType: 'Buyer', notes: [], inboundEmail: { messageId: 'email-id', receivedAt: new Date() },
};
const match = {
  _id: new Types.ObjectId(), borrower: draft.borrower, loanFileNumber: '11111111111',
  clientType: 'Both', assignedAgent: new Types.ObjectId(), buySideAgent: assigned._id,
};
const review = {
  _id: draft._id, existingReferralId: match._id, draft, borrowerName: draft.borrower.name, mcName: mc.name,
  previousLoanNumber: match.loanFileNumber, status: 'pending', processedAt: new Date(),
};
const id = String(draft._id);
const email = jest.mocked(sendTransactionalEmail);

beforeEach(() => {
  process.env = { ...originalEnv, NEXTAUTH_SECRET: 'test-secret' };
  jest.clearAllMocks();
  email.mockResolvedValue(true);
  jest.spyOn(InboundDuplicateReview.collection, 'findOne').mockResolvedValue(null);
  jest.spyOn(InboundDuplicateReview.collection, 'insertOne').mockResolvedValue({} as never);
  jest.spyOn(InboundDuplicateReview.collection, 'updateOne').mockResolvedValue({ matchedCount: 1 } as never);
  jest.spyOn(Referral.collection, 'findOne').mockResolvedValue(null);
  jest.spyOn(Referral.collection, 'find').mockReturnValue({ toArray: async () => [match] } as never);
  jest.spyOn(Referral.collection, 'insertOne').mockResolvedValue({} as never);
  jest.spyOn(Referral.collection, 'updateOne').mockResolvedValue({ matchedCount: 1 } as never);
  jest.spyOn(Notification.collection, 'updateMany').mockResolvedValue({} as never);
  jest.spyOn(Agent.collection, 'findOne').mockResolvedValue(assigned);
  jest.spyOn(LenderMC.collection, 'findOne').mockResolvedValue(mc);
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

it('updates only the file and its silent history, then emails the incoming MC the buyer-side agent', async () => {
  expect(await checkInboundDuplicate(draft, 'LeeS')).toBe('pending_review');
  expect(Referral.collection.updateOne).toHaveBeenCalledWith(
    { _id: match._id, deletedAt: null, loanFileNumber: match.loanFileNumber },
    expect.objectContaining({
      $set: expect.objectContaining({ loanFileNumber: draft.loanFileNumber }),
      $push: { notes: expect.objectContaining({
        authorRole: 'system', content: expect.stringContaining(match.loanFileNumber), emailedTargets: [],
      }) },
    }), expect.anything(),
  );
  expect(Agent.collection.findOne).toHaveBeenCalledWith({ _id: assigned._id }, expect.anything());
  expect(email).toHaveBeenCalledTimes(1);
  expect(email.mock.calls[0][0].to).toEqual([mc.email]);
  expect(email.mock.calls[0][0].text).toContain('720-555-0102');
  expect(email.mock.calls[0][0].text).not.toContain(match.loanFileNumber);
  expect(createDuplicateNotifications).toHaveBeenCalledTimes(1);
  expect(Referral.collection.insertOne).not.toHaveBeenCalled();
});

it.each(['Buyer', 'Seller'] as const)('never sends the opposite agent for an unpaired %s side', async clientType => {
  const otherSide = {
    ...match,
    assignedAgent: assigned._id,
    buySideAgent: clientType === 'Seller' ? assigned._id : null,
    sellSideAgent: clientType === 'Buyer' ? assigned._id : null,
  };
  jest.mocked(Referral.collection.find).mockReturnValueOnce({ toArray: async () => [otherSide] } as never);
  expect(await checkInboundDuplicate({ ...draft, clientType }, 'LeeS')).toBe('pending_review');
  expect(Agent.collection.findOne).not.toHaveBeenCalled();
  expect(email.mock.calls[0][0].text).toContain('No agent is listed yet');
  expect(email.mock.calls[0][0].text).not.toContain(assigned.email);
});

it('holds the review even when another borrower owns the incoming number', async () => {
  jest.mocked(Referral.collection.updateOne).mockRejectedValueOnce({ code: 11000, keyPattern: { loanFileNumber: 1 } });
  expect(await checkInboundDuplicate(draft, 'LeeS')).toBe('pending_review');
  expect(createDuplicateNotifications).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.stringContaining('could not be updated'),
  }));
  expect(Referral.collection.insertOne).not.toHaveBeenCalled();
});

it('retries a failed MC email without overwriting a later file or creating another review', async () => {
  email.mockResolvedValueOnce(false);
  await expect(checkInboundDuplicate(draft, 'LeeS')).rejects.toThrow();
  jest.mocked(InboundDuplicateReview.collection.findOne)
    .mockResolvedValueOnce({ ...review, processedAt: undefined })
    .mockResolvedValueOnce({ _id: new Types.ObjectId() });
  jest.mocked(Referral.collection.findOne).mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...match, loanFileNumber: '33333333333' });
  expect(await checkInboundDuplicate(draft, 'LeeS')).toBe('pending_review');
  expect(Referral.collection.updateOne).toHaveBeenCalledTimes(1);
  expect(InboundDuplicateReview.collection.insertOne).toHaveBeenCalledTimes(1);
  expect(email).toHaveBeenCalledTimes(2);
  jest.mocked(InboundDuplicateReview.collection.findOne).mockResolvedValueOnce(review);
  expect(await checkInboundDuplicate(draft, 'LeeS')).toBe('duplicate');
  expect(email).toHaveBeenCalledTimes(2);
});

it('only acceptance materializes a transfer, preserving a loan conflict in a note', async () => {
  jest.mocked(InboundDuplicateReview.collection.findOne).mockResolvedValue(review);
  jest.mocked(Referral.collection.insertOne).mockRejectedValueOnce({ code: 11000, keyPattern: { loanFileNumber: 1 } });
  expect(await decideInboundDuplicate(id, 'accept', adminId)).toEqual({ status: 'accepted', referralId: id });
  const accepted = jest.mocked(Referral.collection.insertOne).mock.calls[1][0];
  expect(accepted).toMatchObject({
    _id: draft._id, lender: mc._id, origin: 'admin', status: 'New Lead',
    notes: [expect.objectContaining({ content: expect.stringContaining(draft.loanFileNumber!) })],
  });
  expect(accepted.loanFileNumber).toBeUndefined();
  expect(generateAndReconcileAdminTasks).toHaveBeenCalledWith({ referralId: id, trigger: 'referral.created' });
  expect(email).not.toHaveBeenCalled();
});

it('retires the review before sending admin mail and blocks acceptance even if the send must retry', async () => {
  jest.mocked(InboundDuplicateReview.collection.findOne).mockResolvedValue(review);
  jest.mocked(Referral.collection.findOne).mockResolvedValue(match);
  jest.spyOn(User.collection, 'find').mockReturnValue({
    toArray: async () => [{ email: 'admin@example.test' }],
  } as never);
  email.mockResolvedValueOnce(false);
  await expect(requestAgentChange(id)).rejects.toThrow();
  expect(InboundDuplicateReview.collection.updateOne).toHaveBeenCalledWith(
    { _id: draft._id }, expect.objectContaining({
      $set: expect.objectContaining({ status: 'reassignment_requested', requestedAt: expect.any(Date) }),
    }), expect.anything(),
  );
  jest.mocked(InboundDuplicateReview.collection.findOne).mockResolvedValue({
    ...review, status: 'reassignment_requested', requestedAt: new Date(),
  });
  expect(await decideInboundDuplicate(id, 'accept', adminId)).toEqual({ status: 'conflict' });
  expect(await requestAgentChange(id)).toBe('requested');
  expect(email).toHaveBeenLastCalledWith(expect.objectContaining({ to: ['admin@example.test'] }));
  expect(createDuplicateNotifications).toHaveBeenCalledWith(expect.objectContaining({
    referralId: match._id, type: 'agent_reassignment_requested',
  }));
  expect(Referral.collection.insertOne).not.toHaveBeenCalled();
  expect(Referral.collection.updateOne).not.toHaveBeenCalled();
});
