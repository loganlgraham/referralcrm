/** @jest-environment node */

import { GET } from '@/app/api/referrals/[id]/contact-action/route';
import { getCurrentSession } from '@/lib/auth';
import { buildContactActionLink } from '@/lib/referral-links';
import { recordContactTiming } from '@/lib/server/contact-timing';
import { queueFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/referral', () => ({ Referral: { findById: jest.fn() } }));
jest.mock('@/lib/server/activities', () => ({ logReferralActivity: jest.fn() }));
jest.mock('@/lib/server/contact-timing', () => ({ recordContactTiming: jest.fn() }));
jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn() }));
jest.mock('@/lib/server/notifications', () => ({ createAdminAndMcNotifications: jest.fn() }));
jest.mock('@/lib/server/update-request-response', () => ({ maybeNotifyAdminsOnUpdateRequestResponse: jest.fn() }));
jest.mock('@/lib/server/admin-task-reconciler', () => ({ generateAndReconcileAdminTasks: jest.fn(async () => {}) }));
jest.mock('@/lib/referral-links', () => {
  const oldSecret = process.env.CONTACT_ACTION_SECRET;
  process.env.CONTACT_ACTION_SECRET = 'test-only-contact-link';
  const links = jest.requireActual('@/lib/referral-links');
  if (oldSecret === undefined) delete process.env.CONTACT_ACTION_SECRET;
  else process.env.CONTACT_ACTION_SECRET = oldSecret;
  return links;
});

function fixture(clientType = 'Both') {
  const referral = {
    _id: 'ref-1', clientType, org: 'AHA', status: 'Paired', buyStatus: 'Paired', sellStatus: 'Paired',
    buySideAgent: { userId: 'buyer-agent' }, sellSideAgent: { userId: 'seller-agent' },
    buyContactAttempted: false, sla: { lastPairedAt: new Date('2026-01-01') },
    populate: jest.fn().mockReturnThis(), save: jest.fn().mockResolvedValue(undefined),
  };
  (Referral.findById as jest.Mock).mockReturnValue(referral);
  return referral;
}

function click(url: string) {
  return GET({ nextUrl: new URL(url, 'https://referrio.app') } as never, { params: { id: 'ref-1' } });
}

beforeEach(() => {
  jest.clearAllMocks();
  (getCurrentSession as jest.Mock).mockResolvedValue(null);
});

it('records the first buyer attempt once and preserves the separate contact timing measurement', async () => {
  const referral = fixture('Buyer');
  (getCurrentSession as jest.Mock).mockResolvedValue({ user: { role: 'agent', id: 'buyer-agent' } });
  await click('?action=contact-attempted');
  await click('?action=contact-attempted');
  expect(referral.buyContactAttempted).toBe(true);
  expect(referral.buyStatus).toBe('Paired');
  expect(queueFubBuyerStage).toHaveBeenCalledTimes(1);
  expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
  expect(recordContactTiming).toHaveBeenCalledWith('ref-1', referral.sla.lastPairedAt, expect.any(Date), false);
});

it('advances the purchase after signed buyer contact even if the sale is already closed', async () => {
  const referral = fixture();
  referral.status = referral.sellStatus = 'Closed';
  await click(buildContactActionLink('ref-1', 'contact-made', 'buy'));
  expect(referral).toMatchObject({ status: 'Closed', sellStatus: 'Closed', buyStatus: 'In Communication' });
  expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
  expect(recordContactTiming).toHaveBeenCalledWith('ref-1', referral.sla.lastPairedAt, expect.any(Date), true);
});

it.each(['buyer', 'seller'])('uses the assigned %s agent for in-app contact on a dual referral', async role => {
  const referral = fixture();
  (getCurrentSession as jest.Mock).mockResolvedValue({ user: { role: 'agent', id: role + '-agent' } });
  await click('?action=contact-made');
  expect(referral.buyStatus).toBe(role === 'buyer' ? 'In Communication' : 'Paired');
  expect(referral.sellStatus).toBe(role === 'seller' ? 'In Communication' : 'Paired');
  expect(queueFubBuyerStage).toHaveBeenCalledTimes(role === 'buyer' ? 1 : 0);
});

it.each(['Seller', 'Both'])('never syncs a seller link for %s', async clientType => {
  const referral = fixture(clientType);
  await click(buildContactActionLink('ref-1', 'contact-attempted', 'sell'));
  await click(buildContactActionLink('ref-1', 'contact-made', 'sell'));
  expect(referral).toMatchObject({ buyContactAttempted: false, buyStatus: 'Paired', sellStatus: 'In Communication' });
  expect(queueFubBuyerStage).not.toHaveBeenCalled();
});

it('retains legacy buyer links without inferring a purchase from an ambiguous old link', async () => {
  const link = buildContactActionLink('ref-1', 'contact-made');
  const dual = fixture();
  await click(link);
  expect(dual.buyStatus).toBe('Paired');
  expect(queueFubBuyerStage).not.toHaveBeenCalled();
  const buyer = fixture('Buyer');
  await click(link);
  expect(buyer.buyStatus).toBe('In Communication');
  expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1');
});

it('binds each email link to its action and side', async () => {
  const link = buildContactActionLink('ref-1', 'contact-attempted', 'sell');
  expect((await click(link.replace('side=sell', 'side=buy'))).status).toBe(401);
  expect((await click(link.replace('contact-attempted', 'contact-made'))).status).toBe(401);
  expect(Referral.findById).not.toHaveBeenCalled();
});

it.each(['Active Lead', 'Under Contract', 'Closed', 'Lost', 'Terminated'])(
  'leaves a purchase in %s unchanged when an earlier link is clicked', async status => {
    const referral = fixture();
    referral.buyStatus = status;
    await click(buildContactActionLink('ref-1', 'contact-made', 'buy'));
    expect(referral.buyStatus).toBe(status);
    expect(queueFubBuyerStage).not.toHaveBeenCalled();
  },
);
