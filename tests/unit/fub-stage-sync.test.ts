/** @jest-environment node */
import { createHmac } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';

import { GET as retryCron } from '@/app/api/cron/fub-buyer-stages/route';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { queueFubBuyerStage, retryFubBuyerStages } from '@/lib/server/fub-stage-sync';
import { readCustomerLink, writeCustomerLink } from '@/lib/server/intelligence-links';
import { updateFubBuyerStage } from '@/lib/server/live-fub-handoff';
import { IntelligenceLink } from '@/models/intelligence-link';
import { Referral } from '@/models/referral';

jest.mock('@vercel/functions', () => ({ waitUntil: jest.fn() }));
jest.mock('@vercel/functions/oidc', () => ({ getVercelOidcToken: async () => null }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.setTimeout(60_000);

const _id = new Types.ObjectId();
const referralId = String(_id);
const borrower = { referralId, organization: 'AHA' as const, fubAccountId: VERIFIED_FUB_ACCOUNT_ID, participantKey: 'borrower' };
const sender = { ...borrower, actorId: String(new Types.ObjectId()), at: new Date().toISOString() };
const originalEnv = process.env;
const originalFetch = global.fetch;
const background = waitUntil as jest.Mock;
const handoff = jest.fn();
let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'buyer-stage-fixture' });
  await Promise.all([Referral.init(), IntelligenceLink.init()]);
});
beforeEach(async () => {
  jest.clearAllMocks();
  process.env = {
    ...originalEnv, VERCEL_ENV: 'production', REFERRIO_FUB_ACCOUNT_ID: VERIFIED_FUB_ACCOUNT_ID,
    REFERRIO_INTEGRATION_SECRET: 'test-only', CRON_SECRET: 'test-cron',
    REFERRIO_INTELLIGENCE_URL: 'https://fixture.example/api/integration/referrio/customer',
  };
  global.fetch = handoff;
  handoff.mockImplementation(async (_url: URL, options: RequestInit) =>
    Response.json({ ...JSON.parse(String(options.body)).input, changed: true }));
  await Promise.all([Referral.deleteMany({}), IntelligenceLink.deleteMany({})]);
  await Referral.collection.insertOne({
    _id, clientType: 'Both', status: 'Closed', buyStatus: 'Active Lead', sellStatus: 'Closed',
    borrower: { email: 'shared@example.com' }, createdAt: new Date('2026-01-01T12:00:00Z')
  });
});
afterEach(async () => {
  await Promise.all(background.mock.calls.map(([promise]) => promise));
  global.fetch = originalFetch;
  process.env = originalEnv;
  jest.restoreAllMocks();
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const flush = async () => Promise.all(background.mock.calls.map(([promise]) => promise));
const inputs = () => handoff.mock.calls.map(([, options]) => JSON.parse(options.body).input);

it('signs only the linked person ID and purchase stage, then saves the verified receipt', async () => {
  await writeCustomerLink({ ...sender, personId: 123 });
  await flush();
  expect(handoff).toHaveBeenCalledTimes(1);
  const [url, { body, headers }] = handoff.mock.calls[0];
  expect(String(url)).toBe('https://fixture.example/api/integration/referrio/handoff');
  expect(JSON.parse(body)).toEqual({
    organization: 'AHA', account: VERIFIED_FUB_ACCOUNT_ID, operation: 'update_stage',
    input: { personId: 123, stage: 'Showing Homes' },
  });
  expect(headers['x-referrio-signature']).toBe(createHmac('sha256', 'test-only')
    .update('handoff-v1\n' + headers['x-referrio-time'] + '\n' + body).digest('hex'));
  expect((await readCustomerLink(borrower))?.stageSync).toMatchObject({ state: 'confirmed', stage: 'Showing Homes' });
  expect(await retryFubBuyerStages()).toEqual({ sent: 0, skipped: 0, retry: 0 });
});

it('skips missing, mismatched, non-borrower and preview links, seller-only and deleted referrals', async () => {
  await queueFubBuyerStage(referralId);
  await IntelligenceLink.create([
    { ...borrower, organization: 'AFC', fubPersonId: 10 },
    { ...borrower, fubAccountId: 'other', fubPersonId: 20 },
    { ...borrower, participantKey: 'participant:co', fubPersonId: 30 },
  ]);
  await queueFubBuyerStage(referralId);
  await IntelligenceLink.create({ ...borrower, fubPersonId: 40 });
  await queueFubBuyerStage(referralId, 50);
  process.env.VERCEL_ENV = 'preview';
  await queueFubBuyerStage(referralId);
  expect(background).not.toHaveBeenCalled();
  process.env.VERCEL_ENV = 'production';
  await Referral.updateOne({ _id }, { clientType: 'Seller' });
  await queueFubBuyerStage(referralId);
  await flush();
  await Referral.updateOne({ _id }, { clientType: 'Buyer', deletedAt: new Date() });
  await queueFubBuyerStage(referralId);
  await flush();
  expect(handoff).not.toHaveBeenCalled();
});

it('retries a failed sync using the current purchase without changing the saved referral', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  handoff.mockRejectedValueOnce(new Error('Timed out'));
  await writeCustomerLink({ ...sender, personId: 123 });
  await flush();
  expect((await readCustomerLink(borrower))?.stageSync).toEqual({ state: 'retry' });
  expect((await Referral.findById(_id))?.buyStatus).toBe('Active Lead');
  expect((await retryFubBuyerStages()).sent).toBe(0);
  await Referral.updateOne({ _id }, { buyStatus: 'Under Contract' });
  await IntelligenceLink.updateOne(borrower, { stageSyncDueAt: new Date(0) });
  const url = 'https://fixture.example/api/cron/fub-buyer-stages';
  expect((await retryCron(new NextRequest(url))).status).toBe(401);
  const res = await retryCron(new NextRequest(url, { headers: { authorization: 'Bearer test-cron' } }));
  expect(await res.json()).toEqual({ sent: 1, skipped: 0, retry: 0 });
  expect(inputs()).toEqual([{ personId: 123, stage: 'Showing Homes' }, { personId: 123, stage: 'Under Contract' }]);
});

it('keeps the latest purchase when another save occurs during an earlier FUB request', async () => {
  handoff.mockImplementationOnce(async () => {
    await Referral.updateOne({ _id }, { buyStatus: 'Lost', buyLostReason: 'duplicate_or_invalid' });
    await queueFubBuyerStage(referralId);
    await background.mock.calls[1][0];
    return Response.json({ personId: 123, stage: 'Showing Homes', changed: true });
  });
  await writeCustomerLink({ ...sender, personId: 123 });
  await flush();
  expect(inputs()).toEqual([{ personId: 123, stage: 'Showing Homes' }, { personId: 123, stage: 'Trash' }]);
  expect((await readCustomerLink(borrower))?.stageSync).toMatchObject({ state: 'confirmed', stage: 'Trash' });
});

it('protects a shared FUB contact when a duplicate referral is marked lost', async () => {
  const other = new Types.ObjectId();
  await Referral.collection.insertOne({
    _id: other, clientType: 'Buyer', buyStatus: 'Under Contract',
    borrower: { email: 'shared@example.com' }, createdAt: new Date('2026-01-02T12:00:00Z')
  });
  await IntelligenceLink.create({ ...borrower, referralId: other, fubPersonId: 123 });
  await Referral.updateOne({ _id }, { buyStatus: 'Lost', buyLostReason: 'duplicate_or_invalid' });
  await writeCustomerLink({ ...sender, personId: 123 });
  await flush();
  expect(handoff).not.toHaveBeenCalled();
  expect((await readCustomerLink(borrower))?.stageSync).toEqual({ state: 'shared' });
  await Referral.updateOne({ _id: other }, { deletedAt: new Date() });
  await queueFubBuyerStage(referralId);
  await flush();
  expect(inputs()).toEqual([{ personId: 123, stage: 'Trash' }]);
});

it('cancels stale work on unlink and corrects a link without carrying over an old receipt', async () => {
  delete process.env.REFERRIO_INTEGRATION_SECRET;
  await writeCustomerLink({ ...sender, personId: 123 });
  await writeCustomerLink({ ...sender, personId: null });
  process.env.REFERRIO_INTEGRATION_SECRET = 'test-only';
  expect((await retryFubBuyerStages()).sent).toBe(0);
  await writeCustomerLink({ ...sender, personId: 456 });
  await flush();
  await writeCustomerLink({ ...sender, personId: 789 });
  await flush();
  expect(inputs().map(input => input.personId)).toEqual([456, 789]);
});

it('accepts existing progress on pairing but rejects mismatched or unconfirmed responses', async () => {
  handoff.mockResolvedValueOnce(Response.json({ personId: 123, stage: 'Attempted Contact', changed: false }));
  await expect(updateFubBuyerStage(123, 'Lead')).resolves.toMatchObject({ stage: 'Attempted Contact' });
  for (const receipt of [
    { personId: 123, stage: 'Closed', changed: true },
    { personId: 456, stage: 'Showing Homes', changed: true },
    { personId: 123, stage: 'Showing Homes' },
  ]) {
    handoff.mockResolvedValueOnce(Response.json(receipt));
    await expect(updateFubBuyerStage(123, 'Showing Homes')).rejects.toMatchObject({ code: 'stage_unconfirmed' });
  }
});
