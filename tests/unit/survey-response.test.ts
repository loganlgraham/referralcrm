/** @jest-environment node */
import { NextRequest } from 'next/server';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { GET } from '@/app/api/nps/validate/route';
import { POST } from '@/app/api/nps/submit/route';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { NPSToken } from '@/models/nps-token';
import { User } from '@/models/user';
import { Notification } from '@/models/notification';
import { Activity } from '@/models/activity';
import { AdminTask } from '@/models/admin-task';
import {
  loadFeedbackReport,
  feedbackFilters,
} from '@/lib/server/feedback-report';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
const agentId = new Types.ObjectId();
const otherAgentId = new Types.ObjectId();
const mcId = new Types.ObjectId();
const referralId = new Types.ObjectId();
const paymentId = new Types.ObjectId();
const base = {
  type: 'survey',
  referralId,
  paymentId,
  agentId,
  mcId,
  agentName: 'Sarah Johnson',
  mcName: 'Chris Lee',
  includeAgent: true,
  includeMc: true,
  recipientRole: 'client',
  outcome: 'closed',
  recipientName: 'Jamie',
  recipientEmail: 'jamie@example.com',
  sentAt: new Date(),
  expiresAt: new Date(Date.now() + 86400000),
};
const both = {
  otherAgentId,
  otherAgentName: 'Alex Morgan',
  otherPaymentId: new Types.ObjectId(),
  agentSide: 'buy',
  otherAgentSide: 'sell',
  includeOtherAgent: true,
  stage: 'closed',
};
const invite = (token: string, extra: object = {}) =>
  NPSToken.create({ ...base, token, ...extra });
const submit = (token: string, values: object) =>
  POST(
    new NextRequest('http://localhost/api/nps/submit', {
      method: 'POST',
      body: JSON.stringify({ token, ...values }),
    }),
  );
const read = (token: string) =>
  GET(new NextRequest('http://localhost/api/nps/validate?token=' + token)).then(
    (res) => res.json(),
  );
let database: MongoMemoryServer;
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await NPSToken.init();
  await User.collection.insertOne({
    username: 'demo',
    email: 'demo@example.com',
    role: 'admin',
  });
  await Agent.collection.insertMany([
    { _id: agentId, name: base.agentName, email: 'agent@example.com' },
    {
      _id: otherAgentId,
      name: both.otherAgentName,
      email: 'other@example.com',
    },
  ]);
  await LenderMC.collection.insertOne({
    _id: mcId,
    name: base.mcName,
    email: 'mc@example.com',
  });
}, 60000);
beforeEach(async () => {
  await Promise.all([
    NPSToken.deleteMany({}),
    Notification.deleteMany({}),
    Activity.deleteMany({}),
    Agent.updateMany({}, { npsScore: null }),
    LenderMC.updateOne({ _id: mcId }, { npsScore: null }),
  ]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

it('accepts exactly one concurrent client response and sends one notification without feedback or a task', async () => {
  await invite('client');
  const values = { agentScore: 0, mcScore: 9, feedback: ' Private comment ' };
  const attempts = await Promise.all([
    submit('client', values),
    submit('client', values),
  ]);
  expect(attempts.filter((res) => res.ok)).toHaveLength(1);
  expect(await read('client')).toMatchObject({ submitted: true, valid: false });
  expect((await NPSToken.findOne()).feedback).toBe('Private comment');
  expect((await Agent.findById(agentId)).npsScore).toBe(-100);
  expect((await LenderMC.findById(mcId)).npsScore).toBe(100);
  expect(await AdminTask.countDocuments()).toBe(0);
  expect(
    await Notification.countDocuments({ type: 'nps_survey_completed' }),
  ).toBe(1);
  expect(await Activity.countDocuments()).toBe(1);
  expect(JSON.stringify(await Activity.find())).not.toContain(
    'Private comment',
  );
  expect(JSON.stringify(await Notification.find())).not.toContain(
    'Private comment',
  );
});

it('does not reveal or accept a deselected target, IDs, or partner-only fields', async () => {
  await invite('one', { includeAgent: false });
  expect(await read('one')).toEqual({
    valid: true,
    type: 'survey',
    recipientRole: 'client',
    outcome: 'closed',
    mcName: base.mcName,
  });
  for (const values of [
    { agentScore: 9, mcScore: 9 },
    { mcScore: 11 },
    { mcScore: 1.5 },
    { mcScore: 0, willingness: 'yes' },
    { mcScore: 5, mcId: String(mcId) },
    { mcScore: 8, feedback: 'x'.repeat(4001) },
    { score: 10 },
    {},
  ]) {
    expect((await submit('one', values)).status).toBe(400);
  }
  expect(
    (await submit('one', { mcScore: null, feedback: 'Handoff was late.' })).ok,
  ).toBe(true);
  expect((await LenderMC.findById(mcId)).npsScore).toBeNull();
});

it('accepts explicit partner skips without willingness, scores or a follow-up task', async () => {
  for (const [role, field] of [
    ['agent', 'mcScore'],
    ['mc', 'agentScore'],
  ]) {
    await invite(role, {
      recipientRole: role,
      includeAgent: role === 'mc',
      includeMc: role === 'agent',
    });
    expect((await submit(role, {})).status).toBe(400);
    expect(
      (await submit(role, { [field]: null, willingness: 'no' })).status,
    ).toBe(400);
    expect(
      (await submit(role, { [field]: null, feedback: 'No direct contact.' }))
        .ok,
    ).toBe(true);
  }
  expect((await Agent.findById(agentId)).npsScore).toBeNull();
  expect((await LenderMC.findById(mcId)).npsScore).toBeNull();
  expect(await Notification.countDocuments()).toBe(2);
  expect(await AdminTask.countDocuments()).toBe(0);
});

it('accepts a single joint client response and updates each professional independently', async () => {
  await invite('joint', both);
  expect(await read('joint')).toEqual({
    valid: true,
    type: 'survey',
    outcome: 'closed',
    stage: 'closed',
    recipientRole: 'client',
    agentName: base.agentName,
    agentSide: 'buy',
    otherAgentName: both.otherAgentName,
    otherAgentSide: 'sell',
    mcName: base.mcName,
  });
  const answers = { agentScore: 9, otherAgentScore: 0, mcScore: 8 };
  expect(
    (await submit('joint', { ...answers, otherWillingness: 'yes' })).status,
  ).toBe(400);
  expect((await submit('joint', { agentScore: 9, mcScore: 8 })).status).toBe(
    400,
  );
  expect((await submit('joint', answers)).ok).toBe(true);
  expect((await Agent.findById(agentId)).npsScore).toBe(100);
  expect((await Agent.findById(otherAgentId)).npsScore).toBe(-100);
  expect((await LenderMC.findById(mcId)).npsScore).toBe(0);
  expect(await Notification.countDocuments()).toBe(1);
  const notification = await Notification.findOne();
  expect(notification.content).toContain('Sarah Johnson 9/10');
  expect(notification.content).toContain('Alex Morgan 0/10');
  expect(notification.content).toContain('Chris Lee 8/10');
});

it('requires the MC’s willingness for each rated agent, leaving skipped agents out', async () => {
  await invite('consultant', {
    ...both,
    recipientRole: 'mc',
    includeMc: false,
  });
  const answers = {
    agentScore: null,
    otherAgentScore: 10,
    otherWillingness: 'yes',
  };
  for (const invalid of [
    { ...answers, willingness: 'yes' },
    { ...answers, mcScore: 1 },
    { ...answers, agentScore: 8 },
    { ...answers, otherWillingness: undefined },
  ])
    expect((await submit('consultant', invalid)).status).toBe(400);
  expect((await submit('consultant', answers)).ok).toBe(true);
  expect(await NPSToken.findOne()).toMatchObject(answers);
  expect((await Agent.findById(agentId)).npsScore).toBeNull();
  expect((await Agent.findById(otherAgentId)).npsScore).toBe(100);
});

it('stores independent willingness answers when the MC rates both agents', async () => {
  await invite('both-ratings', {
    ...both,
    recipientRole: 'mc',
    includeMc: false,
  });
  const answers = {
    agentScore: 0,
    otherAgentScore: 10,
    willingness: 'no',
    otherWillingness: 'yes',
  };
  expect((await submit('both-ratings', answers)).ok).toBe(true);
  expect(await NPSToken.findOne()).toMatchObject(answers);
  expect((await Agent.findById(agentId)).npsScore).toBe(-100);
  expect((await Agent.findById(otherAgentId)).npsScore).toBe(100);
});

it('allows peer-only agent feedback without asking about a lender who did not close', async () => {
  await invite('peer', {
    ...both,
    recipientRole: 'agent',
    includeAgent: false,
    includeMc: false,
    mcNotUsed: true,
  });
  expect(await read('peer')).toEqual({
    valid: true,
    type: 'survey',
    recipientRole: 'agent',
    outcome: 'closed',
    stage: 'closed',
    otherAgentName: both.otherAgentName,
    otherAgentSide: 'sell',
  });
  const answers = { otherAgentScore: 8 };
  expect(
    (await submit('peer', { ...answers, willingness: 'maybe' })).status,
  ).toBe(400);
  expect(
    (await submit('peer', { ...answers, mcFeedback: 'Not asked' })).status,
  ).toBe(400);
  expect((await submit('peer', answers)).ok).toBe(true);
  expect((await Agent.findById(otherAgentId)).npsScore).toBe(0);
  expect((await LenderMC.findById(mcId)).npsScore).toBeNull();
});

it('restricts each agent to the other agent and MC, without asking about a skipped MC', async () => {
  await invite('buyer', {
    ...both,
    recipientRole: 'agent',
    includeAgent: false,
  });
  await invite('seller', {
    ...both,
    recipientRole: 'agent',
    recipientIsOtherAgent: true,
    includeOtherAgent: false,
  });
  expect(await read('buyer')).toEqual({
    valid: true,
    type: 'survey',
    recipientRole: 'agent',
    outcome: 'closed',
    stage: 'closed',
    otherAgentName: both.otherAgentName,
    otherAgentSide: 'sell',
    mcName: base.mcName,
  });
  expect(await read('seller')).toEqual({
    valid: true,
    type: 'survey',
    recipientRole: 'agent',
    outcome: 'closed',
    stage: 'closed',
    agentName: base.agentName,
    agentSide: 'buy',
    mcName: base.mcName,
  });
  const buyer = { otherAgentScore: 8, mcScore: 9, willingness: 'yes' };
  const seller = { agentScore: 10, mcScore: null };
  expect((await submit('buyer', { ...buyer, agentScore: 10 })).status).toBe(
    400,
  );
  expect(
    (await submit('buyer', { ...buyer, otherWillingness: 'yes' })).status,
  ).toBe(400);
  expect(
    (await submit('seller', { ...seller, otherAgentScore: 9 })).status,
  ).toBe(400);
  expect((await submit('buyer', buyer)).ok).toBe(true);
  expect((await submit('seller', seller)).ok).toBe(true);
  expect((await Agent.findById(otherAgentId)).npsScore).toBe(0);
  expect((await Agent.findById(agentId)).npsScore).toBe(100);
  expect((await LenderMC.findById(mcId)).npsScore).toBe(100);
});

it('excludes hidden names, flags and scores while allowing feedback about a different provider', async () => {
  await invite('outside', {
    ...both,
    includeAgent: false,
    agentNotUsed: true,
    otherAgentNotUsed: true,
  });
  expect(await read('outside')).toEqual({
    valid: true,
    type: 'survey',
    recipientRole: 'client',
    outcome: 'closed',
    stage: 'closed',
    otherAgentName: both.otherAgentName,
    otherAgentSide: 'sell',
    otherAgentNotUsed: true,
    mcName: base.mcName,
  });
  const answers = {
    mcScore: 9,
    otherAgentLimitedContact: true,
    otherAgentFeedback: '  Had an existing relationship.  ',
  };
  for (const invalid of [
    { agentFeedback: 'Not asked' },
    { agentLimitedContact: true },
    { otherAgentLimitedContact: 'none' },
    { mcLimitedContact: true },
    { otherAgentScore: null },
    { otherAgentScore: 0 },
    { mcFeedback: 'Wrong side' },
    { otherAgentFeedback: 'x'.repeat(2001) },
  ])
    expect((await submit('outside', { ...answers, ...invalid })).status).toBe(
      400,
    );
  expect((await submit('outside', answers)).ok).toBe(true);
  expect((await NPSToken.findOne()).otherAgentLimitedContact).toBe(true);
  expect((await NPSToken.findOne()).otherAgentFeedback).toBe(
    'Had an existing relationship.',
  );
  expect((await Agent.findById(otherAgentId)).npsScore).toBeNull();
  expect((await LenderMC.findById(mcId)).npsScore).toBe(100);
  expect(JSON.stringify(await Notification.find())).not.toContain(
    'existing relationship',
  );
  expect(JSON.stringify(await Activity.find())).not.toContain(
    'existing relationship',
  );
});

it('accepts just one contact answer without generating any scores or written comments', async () => {
  await invite('contact', { agentNotUsed: true, includeMc: false });
  expect((await submit('contact', { agentLimitedContact: false })).status).toBe(
    400,
  );
  expect((await submit('contact', { agentLimitedContact: true })).ok).toBe(
    true,
  );
  const saved = await NPSToken.findOne();
  expect(saved.agentLimitedContact).toBe(true);
  expect(saved.agentFeedback).toBeUndefined();
  expect(saved.agentScore).toBeUndefined();
  expect((await Agent.findById(agentId)).npsScore).toBeNull();
});

it('only allows the contact option for agents the client did not use', async () => {
  await invite('rated', { mcNotUsed: true });
  expect(
    (await submit('rated', { agentScore: 8, agentLimitedContact: true }))
      .status,
  ).toBe(400);
  await invite('agent-rater', { recipientRole: 'agent', includeAgent: false });
  expect(
    (
      await submit('agent-rater', {
        mcScore: 8,
        willingness: 'yes',
        agentLimitedContact: true,
      })
    ).status,
  ).toBe(400);
});

it('requires at least one answer if all client questions are qualitative', async () => {
  await invite('neither', { agentNotUsed: true, mcNotUsed: true });
  for (const invalid of [
    {},
    { feedback: '  ', mcFeedback: '\n' },
    { agentScore: null, mcScore: null },
    { agentScore: 4, mcFeedback: 'Timing' },
    { feedback: 'Positive', otherAgentFeedback: 'Hidden' },
  ])
    expect((await submit('neither', invalid)).status).toBe(400);
  const answers = {
    agentFeedback: 'My longtime agent was available.',
    mcFeedback: 'Lower rate.',
  };
  expect((await submit('neither', answers)).ok).toBe(true);
  expect(await NPSToken.findOne()).toMatchObject(answers);
  expect((await Agent.findById(agentId)).npsScore).toBeNull();
  expect((await LenderMC.findById(mcId)).npsScore).toBeNull();
});

it.each([
  { recipientRole: 'agent', includeMc: false },
  {
    ...both,
    recipientRole: 'agent',
    recipientIsOtherAgent: true,
    includeAgent: false,
  },
  { ...both, otherAgentId: agentId },
  { recipientRole: 'mc', includeMc: false, agentNotUsed: true },
  { recipientRole: 'mc', includeAgent: false },
])(
  'rejects a misconfigured self-rating or client-only survey %p',
  async (extra) => {
    await invite('misconfigured', extra);
    expect((await read('misconfigured')).valid).toBe(false);
    expect(
      (await submit('misconfigured', { agentScore: 10, willingness: 'yes' }))
        .ok,
    ).toBe(false);
  },
);

it('weights clients and partners 70/30, including legacy client scores but keeping legacy company scores separate', async () => {
  await NPSToken.create([
    {
      ...base,
      token: 'old',
      type: 'agent',
      targetId: agentId,
      score: 10,
      submitted: true,
    },
    {
      ...base,
      token: 'company',
      type: 'lender',
      targetId: mcId,
      score: 1,
      submitted: true,
    },
  ]);
  await invite('a', { recipientRole: 'agent', includeAgent: false });
  await invite('m', { recipientRole: 'mc', includeMc: false });
  await invite('c');
  expect((await submit('a', { mcScore: 9 })).status).toBe(400);
  expect((await submit('a', { mcScore: null, willingness: 'no' })).status).toBe(
    400,
  );
  expect((await submit('a', { mcScore: 10, willingness: 'yes' })).ok).toBe(
    true,
  );
  expect((await submit('m', { agentScore: 3, willingness: 'maybe' })).ok).toBe(
    true,
  );
  expect((await submit('c', { agentScore: 7, mcScore: 0 })).ok).toBe(true);
  expect((await Agent.findById(agentId)).npsScore).toBe(5);
  expect((await LenderMC.findById(mcId)).npsScore).toBe(-40);
  const report = await loadFeedbackReport(
    feedbackFilters.parse({ days: 'all' }),
  );
  expect(report.people.map((p) => p.overall).sort()).toEqual([-40, 5]);
});

it('isolates unsuccessful feedback by outcome, including a lost referral with no deal', async () => {
  await invite('lost', { outcome: 'unsuccessful', paymentId: null });
  expect(
    (
      await submit('lost', {
        agentScore: 1,
        mcScore: 2,
        feedback: 'Delayed introduction.',
      })
    ).ok,
  ).toBe(true);
  const report = await loadFeedbackReport(
    feedbackFilters.parse({ outcome: 'unsuccessful' }),
  );
  expect(report.responses).toHaveLength(1);
  expect(report.people).toHaveLength(0);
  expect(report.relationships).toHaveLength(0);
  expect(
    (await loadFeedbackReport(feedbackFilters.parse({}))).responses,
  ).toHaveLength(0);
  expect((await Agent.findById(agentId)).npsScore).toBeNull();
  expect((await LenderMC.findById(mcId)).npsScore).toBeNull();
});

it.each([
  { expiresAt: new Date(1) },
  { sentAt: null },
  { sendingAt: new Date() },
])('refuses expired, undelivered and pending links %p', async (extra) => {
  await invite('blocked', extra);
  expect((await read('blocked')).valid).toBe(false);
  expect((await submit('blocked', { agentScore: 7, mcScore: 8 })).ok).toBe(
    false,
  );
  expect(await Notification.countDocuments()).toBe(0);
});

it('only enables the local inbox with an ephemeral lab database and loopback app origin', () => {
  const previous = process.env;
  try {
    process.env = {
      ...previous,
      SURVEY_SANDBOX: '1',
      VERCEL: '',
      VERCEL_ENV: '',
      NEXTAUTH_URL: 'http://127.0.0.1:4317',
      MONGODB_URI: 'mongodb://127.0.0.1:24000/survey-fixture-aa12?tls=false',
    };
    expect(isSurveySandbox()).toBe(true);
    process.env.VERCEL = '1';
    expect(isSurveySandbox()).toBe(false);
    process.env.VERCEL = '';
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:24000/real';
    expect(isSurveySandbox()).toBe(false);
  } finally {
    process.env = previous;
  }
});
