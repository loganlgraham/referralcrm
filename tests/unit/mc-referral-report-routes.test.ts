/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { NextRequest } from 'next/server';

import { GET as list, POST as create } from '@/app/api/admin/mc-referral-reports/route';
import { PATCH as edit, DELETE as remove } from '@/app/api/admin/mc-referral-reports/[id]/route';
import { POST as preview } from '@/app/api/admin/mc-referral-reports/preview/route';
import { POST as send } from '@/app/api/admin/mc-referral-reports/send/route';
import { GET as cron } from '@/app/api/cron/mc-referral-reports/route';
import { requireAdmin } from '@/lib/auth';
import { sendTransactionalEmail } from '@/lib/email';
import { mcReportSince } from '@/lib/server/mc-referral-reports';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { McReferralSchedule } from '@/models/mc-referral-schedule';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/email', () => ({ isTransactionalEmailConfigured: () => true, sendTransactionalEmail: jest.fn() }));

const a = new Types.ObjectId();
const b = new Types.ObjectId();
const inactive = new Types.ObjectId();
const empty = new Types.ObjectId();
const agent = new Types.ObjectId();
const first = new Types.ObjectId();
const outside = new Types.ObjectId();
const body = { mcIds: [String(a), String(b)], cadence: 'weekly', includeMetrics: true };
const forA = { mcId: String(a), cadence: 'weekly', includeMetrics: true };
const secret = 'fixture-only';
const originalEnv = process.env;
const originalFetch = global.fetch;
const mail = jest.mocked(sendTransactionalEmail);
let mongo: MongoMemoryServer;

function request(payload: object, method = 'POST') {
  return new NextRequest('https://example.test/api/admin/mc-referral-reports', {
    method, body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' }
  });
}
function runCron(token = secret) {
  return cron(new NextRequest('https://example.test/api/cron/mc-referral-reports', {
    headers: { authorization: 'Bearer ' + token }
  }));
}
async function schedule() {
  const response = await create(request({ ...body, name: 'Monday', mcIds: [...body.mcIds, String(a)] }));
  expect(response.status).toBe(200);
  const { schedule: record } = await response.json();
  return { params: { id: record.id as string } };
}
const completion = () => Response.json({
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ summary: 'A showing is set for Friday.' }) } }]
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await LenderMC.create([
    { _id: a, name: 'Anne Lee', email: 'anne@example.com' },
    { _id: b, name: 'Chris Lee', email: 'chris@example.com' },
    { _id: inactive, name: 'Former MC', email: 'retired@example.com', active: false },
    { _id: empty, name: 'Pat Lee', email: 'pat@example.com' }
  ]);
  await Agent.collection.insertOne({ _id: agent, name: 'Max Doe', phone: '3035550111', email: 'max@example.com' });
}, 60_000);

beforeEach(async () => {
  jest.clearAllMocks();
  process.env = { ...originalEnv, OPENAI_API_KEY: 'stub', CRON_SECRET: secret };
  global.fetch = jest.fn(async () => completion());
  jest.mocked(requireAdmin).mockResolvedValue({ user: { id: 'admin', role: 'admin' } } as never);
  mail.mockResolvedValue(true);
  await Promise.all([McReferralSchedule.deleteMany({}), Referral.deleteMany({}), Payment.deleteMany({})]);
  const createdAt = new Date(Date.now() - 3600000);
  const shared = { assignedAgent: agent, createdAt, clientType: 'Buyer', status: 'Active Lead' };
  await Referral.collection.insertMany([
    { ...shared, _id: first, borrower: { name: 'Avery Adams', email: 'avery@example.com', phone: '+1 (720) 555-0123' }, lender: a, notes: [
      { content: 'We set up a showing for Friday.', createdAt },
      { authorRole: 'system', authorName: 'Inbound Email Import', content: 'Original MC instructions', createdAt: new Date(createdAt.getTime() - 60000) },
      { content: 'Secret note', createdAt, hiddenFromMc: true }
    ] },
    { ...shared, _id: outside, borrower: { name: 'Outside Buyer', email: 'outside@example.com', phone: '3035550156' }, lender: a, notes: [{ content: 'Other bank', createdAt }] },
    { ...shared, borrower: { name: 'Blake Brooks', email: 'blake@example.com', phone: '7195550145' }, lender: b }
  ]);
  await Payment.collection.insertOne({ referralId: outside, side: 'buy', status: 'under_contract', usedAfc: false });
});

afterAll(async () => {
  global.fetch = originalFetch;
  process.env = originalEnv;
  await mongoose.disconnect();
  await mongo?.stop();
});

it('keeps every admin action and the scheduled job private', async () => {
  jest.mocked(requireAdmin).mockRejectedValue({ status: 403 });
  const context = { params: { id: String(a) } };
  const results = await Promise.all([
    list(), create(request(body)), edit(request(body, 'PATCH'), context), remove(request({}, 'DELETE'), context),
    preview(request(forA)), send(request(body)), runCron('wrong')
  ]);
  expect(results.map(result => result.status)).toEqual([403, 403, 403, 403, 403, 403, 401]);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(mail).not.toHaveBeenCalled();
});

it('previews a single MC using only eligible notes, without sending or saving anything', async () => {
  const response = await preview(request(forA));
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  const { html, empty } = await response.json();
  expect(empty).toBe(false);
  expect(html).toContain('Anne.');
  expect(html).toContain('Avery Adams');
  expect(html).toContain('A showing is set for Friday.');
  expect(html).toContain('303-555-0111');
  expect(html).toContain('max@example.com');
  expect(html).not.toMatch(/Original MC instructions|Secret note|Blake Brooks|Outside Buyer|Other bank|href=|<a\b/i);
  for (const file of ['email-icon.png', 'email-wordmark.png']) {
    const png = readFileSync('public/brand/' + file, 'base64');
    expect(html).toContain('src="data:image/png;base64,' + png + '"');
  }
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const requests = JSON.stringify((global.fetch as jest.Mock).mock.calls);
  expect(requests).toContain('We set up a showing for Friday.');
  expect(requests).not.toMatch(/Original MC instructions|Secret note|Other bank|Blake Brooks/i);
  const second = await (await preview(request({ ...forA, mcId: String(b), includeMetrics: false }))).json();
  expect(second.html).toContain('Blake Brooks');
  expect(second.html).not.toMatch(/Avery Adams|Your month so far/);
  expect(mail).not.toHaveBeenCalled();
  expect(await McReferralSchedule.countDocuments()).toBe(0);
});

it('shows borrower contacts in both sections of previews and delivered emails without sending them to the summarizer', async () => {
  await Referral.collection.insertOne({
    lender: a, clientType: 'Buyer', status: 'Paired', assignedAgent: agent,
    borrower: { name: 'Dana Gray', phone: '9705550134', email: ' dana@example.com ' },
    createdAt: new Date(Date.now() - 20 * 86400000),
  });
  const { html } = await (await preview(request(forA))).json();
  await send(request({ mcIds: [String(a)], includeMetrics: false }));
  expect(mail).toHaveBeenCalledTimes(1);
  const message = mail.mock.calls[0][0];
  for (const part of [html, message.html, message.text]) {
    const [recent, unchanged] = part.split('No changes ');
    expect(recent).toContain('Avery Adams');
    expect(recent).toContain('720-555-0123');
    expect(recent).toContain('avery@example.com');
    expect(recent).not.toMatch(/970-555-0134|dana@example\.com/);
    expect(unchanged).toContain('Dana Gray');
    expect(unchanged).toContain('970-555-0134');
    expect(unchanged).toContain('dana@example.com');
    expect(unchanged).not.toMatch(/720-555-0123|avery@example\.com/);
    expect(part).not.toMatch(/719-555-0145|blake@example\.com|303-555-0156|outside@example\.com|mailto:|tel:|href=/i);
  }
  expect(global.fetch).toHaveBeenCalledTimes(2);
  const requests = JSON.stringify((global.fetch as jest.Mock).mock.calls);
  expect(requests).not.toMatch(/@example\.com|555[ .-]?01(?:11|23|34|45|56)/i);
});

it('credits the actual outreach author in preview and delivery even if the model repeats the wrong actor', async () => {
  const notes = [
    { authorName: 'Kristen Truong', authorRole: 'admin', content: "I CTE'd the buyer. No response yet.", createdAt: new Date() },
    { authorName: 'Private Person', authorRole: 'agent', content: 'CTE', createdAt: new Date(), hiddenFromMc: true }
  ];
  await Referral.collection.updateOne({ _id: first }, { $set: { notes } });
  global.fetch = jest.fn(async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      summary: 'The agent called, texted, and emailed the buyer. No response yet.'
    }) } }]
  }));
  const { html } = await (await preview(request(forA))).json();
  await send(request({ mcIds: [String(a)], includeMetrics: false }));
  expect(mail).toHaveBeenCalledTimes(1);
  const message = mail.mock.calls[0][0];
  for (const part of [html, message.html, message.text]) {
    expect(part).toContain('Kristen Truong called, texted, and emailed the buyer. No response yet.');
    expect(part).not.toMatch(/Private Person|The agent called|\bCTE\b/);
    expect(part.match(/called, texted, and emailed/g)).toHaveLength(1);
  }
  const requests = JSON.stringify((global.fetch as jest.Mock).mock.calls);
  expect(requests).toContain('Kristen Truong');
  expect(requests).not.toContain('Private Person');
});

it('keeps a newly imported referral in the email without summarizing the MC’s own intake', async () => {
  const intake = {
    authorRole: 'system', authorName: 'Inbound Email Import', content: 'Original MC instructions', createdAt: new Date()
  };
  await Referral.collection.updateOne({ _id: first }, { $set: { notes: [intake] } });
  const { html } = await (await preview(request(forA))).json();
  expect(html).toContain('Avery Adams');
  expect(html).not.toContain(intake.content);
  await send(request({ mcIds: [String(a)], includeMetrics: false }));
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mail.mock.calls[0][0].text).toContain('Avery Adams');
  expect(mail.mock.calls[0][0].text).not.toContain(intake.content);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('rejects custom recipients, inactive MCs, invalid IDs and empty schedules', async () => {
  for (const invalid of [{ mcIds: [] }, { mcIds: ['bad'] }, { mcIds: [String(inactive)] }, { to: 'elsewhere@example.com' }]) {
    expect((await create(request({ ...body, ...invalid }))).status).toBe(400);
  }
  expect((await preview(request({ ...forA, mcId: String(inactive) }))).status).toBe(400);
  expect((await send(request({ mcIds: body.mcIds, includeMetrics: true, recipients: ['bad@example.com'] }))).status).toBe(400);
  expect(mail).not.toHaveBeenCalled();
});

it('saves, lists, pauses, edits, resumes and deletes a recurring selection', async () => {
  const context = await schedule();
  const { mcs, schedules } = await (await list()).json();
  expect(mcs.map((mc: { email: string }) => mc.email)).toEqual(['anne@example.com', 'chris@example.com', 'pat@example.com']);
  expect(schedules).toEqual([expect.objectContaining({ ...body, name: 'Monday', enabled: true, lastResult: null })]);
  expect(schedules[0]).not.toHaveProperty('deliveries');
  const update = async (data: object) => (await (await edit(request(data, 'PATCH'), context)).json()).schedule;
  expect((await update({ enabled: false })).enabled).toBe(false);
  expect(await update({ cadence: 'monthly', includeMetrics: false, mcIds: [String(a)] })).toMatchObject({
    name: 'Monday', cadence: 'monthly', enabled: false, includeMetrics: false, mcIds: [String(a)]
  });
  expect((await update({ enabled: true })).enabled).toBe(true);
  expect((await remove(request({}, 'DELETE'), context)).status).toBe(200);
  expect((await (await list()).json()).schedules).toEqual([]);
  expect(mail).not.toHaveBeenCalled();
});

it('sends separate one-time updates and skips empty MCs', async () => {
  const response = await send(request({ mcIds: [...body.mcIds, String(a), String(empty)], includeMetrics: false }));
  expect(await response.json()).toEqual({ sent: 2, skipped: 1, failed: 0 });
  expect(mail).toHaveBeenCalledTimes(2);
  for (const [message] of mail.mock.calls) {
    const anne = message.to[0] === 'anne@example.com';
    expect(message.html).toContain('https://referrio.app/brand/email-icon.png');
    expect(message.html).toContain('https://referrio.app/brand/email-wordmark.png');
    expect(message.html).not.toContain('data:image/');
    expect(message.to).toEqual([anne ? 'anne@example.com' : 'chris@example.com']);
    expect(message.cc).toBeUndefined();
    for (const content of [message.html, message.text]) {
      expect(content).toContain(anne ? 'Avery Adams' : 'Blake Brooks');
      expect(content).not.toContain(anne ? 'Blake Brooks' : 'Avery Adams');
      expect(content).not.toMatch(/Outside Buyer|Secret note|Your month so far/);
    }
  }
});

it('preserves pending deliveries on rename, prevents unlocking a running job and allows pause', async () => {
  const context = await schedule();
  const due = new Date(Date.now() - 5000);
  await McReferralSchedule.updateOne({}, { $set: { nextRunAt: due } });
  const rename = () => edit(request({ name: 'Monday morning' }, 'PATCH'), context);
  expect((await (await rename()).json()).schedule.nextRunAt).toBe(due.toISOString());
  await McReferralSchedule.updateOne({}, { $set: { lockedUntil: new Date(Date.now() + 60000) } });
  expect((await rename()).status).toBe(409);
  expect((await edit(request({ enabled: false }, 'PATCH'), context)).status).toBe(200);
  expect((await McReferralSchedule.findOne().lean())?.lockedUntil).toBeNull();
  const resumed = await edit(request({ enabled: true }, 'PATCH'), context);
  expect(new Date((await resumed.json()).schedule.nextRunAt).getTime()).toBeGreaterThan(Date.now());
});

it.each(['hide', 'transfer', 'outside', 'contact'])('discards a stale draft on a mid-summary change (%s)', async change => {
  global.fetch = jest.fn(async () => {
    if (change === 'outside') {
      await Payment.collection.insertOne({ referralId: first, side: 'buy', status: 'under_contract', usedAfc: false });
    } else if (change === 'contact') {
      await Referral.collection.updateOne({ _id: first }, { $set: { 'borrower.phone': '7205550167' } });
    } else {
      const fields = change === 'transfer' ? { lender: b } : { 'notes.0.hiddenFromMc': true };
      await Referral.collection.updateOne({ _id: first }, { $set: fields });
    }
    return completion();
  });
  const response = await send(request({ mcIds: [String(a)], includeMetrics: true }));
  expect(await response.json()).toEqual({ sent: 0, skipped: 1, failed: 0 });
  expect(mail).not.toHaveBeenCalled();
});

it('handles overlapping cron requests once and tracks the cutoff per successful MC', async () => {
  const context = await schedule();
  await McReferralSchedule.updateOne({}, { $set: { nextRunAt: new Date(Date.now() - 5000) } });
  mail.mockImplementation(async message => message.to[0] === 'anne@example.com');
  await Promise.all([runCron(), runCron()]);
  await runCron();
  expect(mail).toHaveBeenCalledTimes(2);
  const record = await McReferralSchedule.findById(context.params.id).lean();
  expect(record?.nextRunAt.getTime()).toBeGreaterThan(Date.now());
  expect(record?.lastResult).toEqual({ sent: 1, skipped: 0, failed: 1 });
  expect(record?.deliveries[String(a)].lastSentAt).toEqual(record?.lastRunAt);
  expect(record?.deliveries[String(b)].lastSentAt).toBeNull();
  expect(JSON.stringify(record)).not.toMatch(/Avery|Blake|@example|Secret note/);
  const followup = await (await preview(request({ ...forA, scheduleId: context.params.id }))).json();
  expect(followup.html).toContain('No changes');
  expect(followup.html).not.toContain('Recent activity');
  expect(mail).toHaveBeenCalledTimes(2);
});

it('resumes an interrupted delivery without resending completed MCs, and ignores paused schedules', async () => {
  await schedule();
  const nextRunAt = new Date(Date.now() - 5000);
  await McReferralSchedule.updateOne({}, { $set: {
    enabled: false, nextRunAt, [`deliveries.${a}`]: { attemptedFor: nextRunAt, lastSentAt: nextRunAt, outcome: 'sent' }
  } });
  await runCron();
  expect(mail).not.toHaveBeenCalled();
  await McReferralSchedule.updateOne({}, { $set: { enabled: true } });
  await runCron();
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mail.mock.calls[0][0].to).toEqual(['chris@example.com']);
  expect((await McReferralSchedule.findOne().lean())?.lastResult).toEqual({ sent: 2, skipped: 0, failed: 0 });
});

it('anchors the first reporting window to local wall time across spring DST', () => {
  const now = new Date('2026-03-09T13:00:00Z');
  expect(mcReportSince({ now, cadence: 'weekly', includeMetrics: false })).toEqual(new Date('2026-03-02T14:00:00Z'));
});
