/** @jest-environment node */
import { Types } from 'mongoose';
import { createDuplicateNotifications, getNotifications } from '@/lib/server/notifications';
import { InboundDuplicateReview } from '@/models/inbound-duplicate-review';
import { Notification } from '@/models/notification';
import { User } from '@/models/user';

const admin = new Types.ObjectId();
const secondAdmin = new Types.ObjectId();
const review = new Types.ObjectId();
const details = {
  referralId: new Types.ObjectId(),
  actorRole: 'system', actorName: 'Import', borrowerName: 'Borrower', content: 'Duplicate referral for paid@example.com.',
};
const duplicate = { ...details, type: 'duplicate_referral' as const, duplicateReviewId: review };
const cursor = (...docs: unknown[]) => ({ toArray: async () => docs }) as never;

afterEach(() => { jest.restoreAllMocks(); });

it('upserts a separate, retry-safe notification per admin and alert type', async () => {
  const admins = jest.spyOn(User.collection, 'find').mockReturnValue(cursor({ _id: admin }, { _id: secondAdmin }));
  const write = jest.spyOn(Notification.collection, 'updateOne').mockResolvedValue({} as never);
  await createDuplicateNotifications({ ...duplicate, duplicateReviewId: String(review) });
  await createDuplicateNotifications({ ...duplicate, type: 'agent_reassignment_requested' });
  expect(admins).toHaveBeenCalledWith({ role: 'admin' }, expect.anything());
  expect(write).toHaveBeenCalledTimes(4);
  for (const userId of [admin, secondAdmin]) {
    for (const type of ['duplicate_referral', 'agent_reassignment_requested']) {
      expect(write).toHaveBeenCalledWith(
        { userId, duplicateReviewId: review, type },
        { $setOnInsert: expect.objectContaining({ ...details, readAt: null, createdAt: expect.any(Date) }) },
        expect.objectContaining({ upsert: true })
      );
    }
  }
  expect(Notification.schema.indexes()).toContainEqual([
    { duplicateReviewId: 1, type: 1, userId: 1 },
    expect.objectContaining({ unique: true, partialFilterExpression: { duplicateReviewId: { $type: 'objectId' } } }),
  ]);
  write.mockRejectedValueOnce(new Error('Failed delivery'));
  await expect(createDuplicateNotifications(duplicate)).rejects.toThrow('Failed delivery');
});

it('includes read pending reviews past the recent list limit and keeps MC alerts separate', async () => {
  const reassigned = new Types.ObjectId();
  const read = { ...duplicate, _id: new Types.ObjectId(), userId: admin, readAt: new Date() };
  const find = jest.spyOn(Notification.collection, 'find')
    .mockReturnValueOnce(cursor(
      { ...read, _id: new Types.ObjectId(), duplicateReviewId: reassigned, type: 'agent_reassignment_requested' },
      { ...read, _id: new Types.ObjectId(), duplicateReviewId: reassigned },
    ))
    .mockReturnValueOnce(cursor(read));
  jest.spyOn(InboundDuplicateReview.collection, 'find').mockReturnValue(cursor(
    { _id: review, status: 'pending' }, { _id: reassigned, status: 'reassignment_requested' },
  ));
  const alerts = await getNotifications(String(admin), 2);
  expect(find).toHaveBeenLastCalledWith({
    userId: admin, type: 'duplicate_referral', duplicateReviewId: { $in: [review] },
  }, expect.anything());
  expect(alerts).toMatchObject([
    { type: 'agent_reassignment_requested', duplicateStatus: undefined },
    { type: 'duplicate_referral', duplicateStatus: 'reassignment_requested' },
    { duplicateReviewId: String(review), duplicateStatus: 'pending', readAt: read.readAt, content: details.content },
  ]);
});
