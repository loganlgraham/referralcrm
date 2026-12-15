/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, PATCH } from '@/app/api/admin/aha-auto-assign/route';
import { getCurrentSession } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { readAhaAutoAssignOwner } from '@/lib/server/aha-auto-assign-settings';
import { liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { AccountOwner } from '@/models/account-owner';
import { User } from '@/models/user';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/live-fub-handoff', () => ({ liveFubEnabled: jest.fn() }));
jest.mock('@/models/account-owner', () => ({
  ACCOUNT_OWNER_KEY: 'referrio',
  AccountOwner: { findOne: jest.fn(), updateOne: jest.fn() },
}));
jest.mock('@/models/user', () => ({ User: { collection: { findOne: jest.fn() } } }));

const ownerId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const otherId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const changedAt = new Date('2026-12-15T19:15:00Z');
const on = { changedAt, changedBy: ownerId, enabled: true };
const originalEnv = process.env.VERCEL_ENV;

function account(ahaAutoAssign?: typeof on) {
  (AccountOwner.findOne as jest.Mock).mockReturnValue({
    select: () => ({ lean: async () => ({ ownerUserId: ownerId, ahaAutoAssign }) }),
  });
}

function request(body?: unknown, site = 'same-origin') {
  return new NextRequest('https://referrio.app/api/admin/aha-auto-assign', {
    method: body === undefined ? 'GET' : 'PATCH',
    headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('AHA email auto-assignment setting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.VERCEL_ENV = 'production';
    (getCurrentSession as jest.Mock).mockResolvedValue({ user: { role: 'admin', id: ownerId } });
    (User.collection.findOne as jest.Mock).mockResolvedValue({ role: 'admin' });
    (AccountOwner.updateOne as jest.Mock).mockResolvedValue({ matchedCount: 1 });
    jest.mocked(liveFubEnabled).mockReturnValue(true);
    account();
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalEnv;
  });

  it('defaults off without writing and stores a switch-on by the current owner', async () => {
    expect(await readAhaAutoAssignOwner()).toBeNull();
    const initial = await GET(request());
    expect(initial.headers.get('Cache-Control')).toContain('no-store');
    expect(await initial.json()).toEqual({ enabled: false, production: true, live: true });
    expect(AccountOwner.updateOne).not.toHaveBeenCalled();
    const saved = await PATCH(request({ enabled: true }));
    expect(await saved.json()).toMatchObject({ enabled: true });
    expect(AccountOwner.updateOne).toHaveBeenCalledWith(
      { key: 'referrio', ownerUserId: ownerId, 'ahaAutoAssign.changedAt': null },
      { $set: { ahaAutoAssign: { enabled: true, changedBy: ownerId, changedAt: expect.any(Date) } } },
    );
  });

  it('does not reset the activation window on repeated requests or accept delayed mail', async () => {
    account(on);
    expect((await PATCH(request({ enabled: true }))).status).toBe(200);
    expect(AccountOwner.updateOne).not.toHaveBeenCalled();
    expect(await readAhaAutoAssignOwner(new Date(changedAt.getTime() - 1))).toBeNull();
    expect(await readAhaAutoAssignOwner(new Date('invalid'))).toBeNull();
    expect(await readAhaAutoAssignOwner(changedAt)).toBe(ownerId);
    account({ ...on, changedBy: otherId });
    expect(await readAhaAutoAssignOwner()).toBeNull();
  });

  it('rejects cross-site, signed-out, malformed and non-owner requests', async () => {
    expect((await PATCH(request({ enabled: true }, 'cross-site'))).status).toBe(403);
    (getCurrentSession as jest.Mock).mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(401);
    expect((await PATCH(request({ enabled: 'true' }))).status).toBe(400);
    expect(connectMongo).not.toHaveBeenCalled();
    (getCurrentSession as jest.Mock).mockResolvedValue({ user: { role: 'admin', id: otherId } });
    expect((await GET(request())).status).toBe(403);
    expect((await PATCH(request({ enabled: true, ownerUserId: ownerId }))).status).toBe(403);
    expect(AccountOwner.updateOne).not.toHaveBeenCalled();
  });

  it.each([null, { role: 'agent' }, { role: 'admin', disabled: true }, { role: 'admin', status: 'inactive' }])(
    'rechecks stored owner authority for settings and inbound delivery with user %j', async user => {
      account(on);
      (User.collection.findOne as jest.Mock).mockResolvedValue(user);
      expect(await readAhaAutoAssignOwner()).toBeNull();
      expect((await PATCH(request({ enabled: false }))).status).toBe(403);
      expect(AccountOwner.updateOne).not.toHaveBeenCalled();
    },
  );

  it('blocks all preview writes and only allows switching off during a production FUB outage', async () => {
    process.env.VERCEL_ENV = 'preview';
    expect((await PATCH(request({ enabled: true }))).status).toBe(403);
    account(on);
    expect((await PATCH(request({ enabled: false }))).status).toBe(403);
    process.env.VERCEL_ENV = 'production';
    jest.mocked(liveFubEnabled).mockReturnValue(false);
    expect((await PATCH(request({ enabled: true }))).status).toBe(409);
    expect(AccountOwner.updateOne).not.toHaveBeenCalled();
    const saved = await PATCH(request({ enabled: false }));
    expect(await saved.json()).toEqual({ enabled: false, production: true, live: false });
    expect(AccountOwner.updateOne).toHaveBeenCalledWith(
      { key: 'referrio', ownerUserId: ownerId, 'ahaAutoAssign.changedAt': changedAt },
      { $set: { ahaAutoAssign: { enabled: false, changedBy: ownerId, changedAt: expect.any(Date) } } },
    );
  });

  it('reports a concurrent change when the settings write does not match', async () => {
    (AccountOwner.updateOne as jest.Mock).mockResolvedValue({ matchedCount: 0 });
    expect((await PATCH(request({ enabled: true }))).status).toBe(409);
  });
});
