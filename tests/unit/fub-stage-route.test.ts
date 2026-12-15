/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/referrals/[id]/intelligence/route';
import { fetchCustomerIntelligence } from '@/lib/intelligence/remote';
import { queueFubBuyerStage, readFubBuyerStage } from '@/lib/server/fub-stage-sync';
import { readCustomerLink } from '@/lib/server/intelligence-links';
import { liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { allowedMutation, loadAuthorized } from '@/lib/server/referral-fub-context';

jest.mock('@/lib/server/fub-stage-sync', () => ({ queueFubBuyerStage: jest.fn(), readFubBuyerStage: jest.fn() }));
jest.mock('@/lib/server/live-fub-handoff', () => ({ liveFubEnabled: jest.fn() }));
jest.mock('@/lib/server/referral-fub-context', () => ({ allowedMutation: jest.fn(), loadAuthorized: jest.fn() }));
jest.mock('@/lib/server/intelligence-links', () => ({ readCustomerLink: jest.fn() }));
jest.mock('@/lib/intelligence/remote', () => ({ fetchCustomerIntelligence: jest.fn() }));

const viewer = {
  ok: true, isAdmin: true, organization: 'AHA', configured: true,
  referralId: 'ref-1', url: 'fixture', secret: 'fixture', accountId: '1846967076',
};
const url = 'https://referrio.app/api/referrals/ref-1/intelligence';
const context = { params: { id: viewer.referralId } };
const requestSync = (expectedStage = 'Showing Homes', expectedPersonId = 123) => POST(new NextRequest(url, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ expectedPersonId, expectedStage }),
}), context);

beforeEach(() => {
  jest.clearAllMocks();
  (allowedMutation as jest.Mock).mockReturnValue(true);
  (liveFubEnabled as jest.Mock).mockReturnValue(true);
  (loadAuthorized as jest.Mock).mockResolvedValue(viewer);
  (readFubBuyerStage as jest.Mock).mockResolvedValue('Showing Homes');
  (queueFubBuyerStage as jest.Mock).mockResolvedValue(true);
  (readCustomerLink as jest.Mock).mockResolvedValue({ fubPersonId: 123 });
  (fetchCustomerIntelligence as jest.Mock).mockResolvedValue({ state: 'no_records', personStage: 'Lead' });
});

it('shows the proposed change to an authorized admin, with no write until explicitly requested', async () => {
  const read = await GET(new NextRequest(url), context);
  expect((await read.json()).link).toMatchObject({ personId: 123, stageTarget: 'Showing Homes' });
  expect(queueFubBuyerStage).not.toHaveBeenCalled();
  expect((await requestSync()).status).toBe(202);
  expect(queueFubBuyerStage).toHaveBeenCalledWith('ref-1', 123, 'Showing Homes');
});

it('keeps FUB activity visible without a sync button or stale receipt on an excluded purchase', async () => {
  (readFubBuyerStage as jest.Mock).mockResolvedValueOnce(null);
  (readCustomerLink as jest.Mock).mockResolvedValueOnce({
    fubPersonId: 123, stageSync: { state: 'confirmed', stage: 'Showing Homes' },
  });
  const panel = await (await GET(new NextRequest(url), context)).json();
  expect(readFubBuyerStage).toHaveBeenCalledWith('ref-1', 123);
  expect(panel.link).toEqual({ personId: 123, participantKey: 'borrower' });
  expect(panel.activity.personStage).toBe('Lead');
  (queueFubBuyerStage as jest.Mock).mockResolvedValueOnce(false);
  expect((await requestSync()).status).toBe(409);
});

it('does not offer to undo progress or repeat a confirmed stage', async () => {
  (readFubBuyerStage as jest.Mock).mockResolvedValueOnce('Lead');
  (fetchCustomerIntelligence as jest.Mock).mockResolvedValueOnce({ state: 'no_records', personStage: 'Attempted Contact' });
  expect((await (await GET(new NextRequest(url), context)).json()).link.stageTarget).toBeUndefined();
  (readCustomerLink as jest.Mock).mockResolvedValueOnce({
    fubPersonId: 123, stageSync: { state: 'confirmed', stage: 'Showing Homes' },
  });
  expect((await (await GET(new NextRequest(url), context)).json()).link.stageTarget).toBeUndefined();
});

it('rejects invalid links, preview, cross-origin and unauthorized requests before checking the purchase', async () => {
  expect((await requestSync('Showing Homes', -1)).status).toBe(409);
  (loadAuthorized as jest.Mock).mockResolvedValueOnce({ ...viewer, isAdmin: false });
  expect((await requestSync()).status).toBe(403);
  (allowedMutation as jest.Mock).mockReturnValueOnce(false);
  expect((await requestSync()).status).toBe(403);
  (liveFubEnabled as jest.Mock).mockReturnValueOnce(false);
  expect((await requestSync()).status).toBe(503);
  expect(queueFubBuyerStage).not.toHaveBeenCalled();
});
