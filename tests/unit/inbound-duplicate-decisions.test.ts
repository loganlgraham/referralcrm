/** @jest-environment node */
import { POST } from '@/app/api/admin/inbound-duplicates/[id]/route';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { decideInboundDuplicate } from '@/lib/server/inbound-duplicates';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/inbound-duplicates', () => ({ decideInboundDuplicate: jest.fn() }));

const reviewId = '1234567890abcdef12345678';
const adminId = '1234567890abcdef12345679';
const session = jest.mocked(getCurrentSession);
const decide = jest.mocked(decideInboundDuplicate);
function submit(decision: string, id = reviewId) {
  return POST(new Request('https://referrio.app/api/admin/inbound-duplicates/' + id, {
    method: 'POST',
    body: JSON.stringify({ decision, borrower: { name: 'Ignored' }, adminId: 'ignored' }),
  }), { params: { id } });
}

beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ user: { role: 'admin', id: adminId } } as never);
});

it('requires a signed-in admin and a valid decision before looking up a review', async () => {
  session.mockResolvedValueOnce(null);
  expect((await submit('accept')).status).toBe(401);
  session.mockResolvedValueOnce({ user: { role: 'mc' } } as never);
  expect((await submit('accept')).status).toBe(403);
  expect((await submit('reject', 'invalid')).status).toBe(400);
  expect((await submit('reassign')).status).toBe(400);
  expect(connectMongo).not.toHaveBeenCalled();
  expect(decide).not.toHaveBeenCalled();
});

it('only forwards the server identity and decision, and reports stale requests to the bell', async () => {
  decide.mockResolvedValueOnce({ status: 'accepted', referralId: reviewId });
  expect(await (await submit('accept')).json()).toEqual({ status: 'accepted', referralId: reviewId });
  expect(decide).toHaveBeenCalledWith(reviewId, 'accept', adminId);
  decide.mockResolvedValueOnce({ status: 'conflict' });
  expect((await submit('reject')).status).toBe(409);
  decide.mockResolvedValueOnce(null);
  expect((await submit('reject')).status).toBe(404);
});
