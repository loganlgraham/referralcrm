/** @jest-environment node */
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { loadAuthorized } from '@/lib/server/referral-fub-context';
import { authorizeFubViewer } from '@/lib/server/intelligence-viewer';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/intelligence-viewer', () => ({ authorizeFubViewer: jest.fn() }));
jest.mock('@/models/referral', () => ({ Referral: { findById: jest.fn() } }));

beforeEach(() => jest.clearAllMocks());

it.each(['AHA', 'AHA_OOS', 'AGIT', null])('checks the verified account for %s and only exposes individual mappings for AHA', async (designation) => {
  const agentId = '507f1f77bcf86cd799439012';
  const session = { user: { id: 'admin', role: 'admin' } };
  (getCurrentSession as jest.Mock).mockResolvedValue(session);
  const referral = { origin: 'agent', org: 'AFC', clientType: 'Buyer',
    buySideAgent: designation ? { _id: agentId, name: 'Assigned Agent', ahaDesignation: designation } : null };
  (Referral.findById as jest.Mock).mockReturnValue({
    select: jest.fn().mockReturnThis(), populate: jest.fn().mockReturnThis(), lean: async () => referral,
  });
  (authorizeFubViewer as jest.Mock).mockResolvedValue({ access: { ok: true }, role: 'admin', userId: 'admin' });
  const id = '507f1f77bcf86cd799439011';
  await expect(loadAuthorized(id)).resolves.toMatchObject({
    ok: true, organization: 'AHA', agentId: designation === 'AHA' ? agentId : null,
    referrioAgent: designation ? 'Assigned Agent' : null,
  });
  expect(authorizeFubViewer).toHaveBeenCalledWith({
    session, organization: 'AHA', accountId: VERIFIED_FUB_ACCOUNT_ID, canViewReferral: true,
  });
  (authorizeFubViewer as jest.Mock).mockResolvedValue({ access: { ok: false, status: 403, reason: 'revoked' } });
  await expect(loadAuthorized(id)).resolves.toEqual({ ok: false, status: 403, reason: 'revoked' });
});

it('rejects unauthenticated FUB reads before opening Mongo or looking up a referral', async () => {
  (getCurrentSession as jest.Mock).mockResolvedValue(null);

  await expect(loadAuthorized('507f1f77bcf86cd799439011')).resolves.toEqual({
    ok: false, status: 401, reason: 'unauthenticated',
  });
  expect(connectMongo).not.toHaveBeenCalled();
  expect(Referral.findById).not.toHaveBeenCalled();
});

it('keeps invalid referral IDs as a 404 without querying Mongo', async () => {
  (getCurrentSession as jest.Mock).mockResolvedValue(null);

  await expect(loadAuthorized('not-an-id')).resolves.toEqual({
    ok: false, status: 404, reason: 'referral',
  });
  expect(connectMongo).not.toHaveBeenCalled();
  expect(Referral.findById).not.toHaveBeenCalled();
});
