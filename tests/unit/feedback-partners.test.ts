/** @jest-environment node */
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { feedbackFilters, loadFeedbackReport } from '@/lib/server/feedback-report';
import { updateNPSScore } from '@/lib/server/nps';
import { preferredMcs } from '@/lib/server/preferred-mcs';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { NPSToken } from '@/models/nps-token';
import { Referral } from '@/models/referral';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));

const buyer = new Types.ObjectId();
const seller = new Types.ObjectId();
const mc = new Types.ObjectId();
const base = {
  type: 'survey',
  submitted: true,
  outcome: 'closed',
  paymentId: new Types.ObjectId(),
  otherPaymentId: new Types.ObjectId(),
  referralId: new Types.ObjectId(),
  agentId: buyer,
  agentName: 'Avery',
  agentSide: 'buy',
  otherAgentId: seller,
  otherAgentName: 'Max',
  otherAgentSide: 'sell',
  mcId: mc,
  mcName: 'Chris',
  recipientEmail: 'test@example.com',
  submittedAt: new Date(),
  sentAt: new Date(),
  expiresAt: new Date(Date.now() + 86400000),
};
const report = (filters = {}) => loadFeedbackReport(feedbackFilters.parse({ days: 'all', ...filters }));
let db: MongoMemoryServer;
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  await Agent.collection.insertMany([
    { _id: buyer, name: 'Avery', ahaDesignation: 'AHA' },
    { _id: seller, name: 'Max', ahaDesignation: 'AHA_OOS' },
  ]);
  await LenderMC.collection.insertOne({ _id: mc, name: 'Chris', active: true });
}, 60000);

beforeEach(async () => {
  await Promise.all([NPSToken.deleteMany({}), Referral.deleteMany({})]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

it('separates peer ratings from both MC relationships and credits each agent on the shared closing', async () => {
  await NPSToken.insertMany([
    {
      ...base,
      token: 'client',
      recipientRole: 'client',
      recipientName: 'Taylor',
      agentScore: 0,
      otherAgentScore: 10,
      mcScore: 8,
      feedback: 'The closing was delayed.',
    },
    {
      ...base,
      token: 'mc',
      recipientRole: 'mc',
      recipientName: 'Chris',
      agentScore: 7,
      otherAgentScore: 10,
      willingness: 'no',
      otherWillingness: 'yes',
    },
    {
      ...base,
      token: 'buy',
      recipientRole: 'agent',
      recipientName: 'Avery',
      mcScore: 4,
      otherAgentScore: 1,
      willingness: 'no',
    },
    {
      ...base,
      token: 'sell',
      recipientRole: 'agent',
      recipientName: 'Max',
      recipientIsOtherAgent: true,
      mcScore: 9,
      agentScore: 10,
      willingness: 'yes',
    },
  ]);
  await Referral.collection.insertOne({ origin: 'agent', assignedAgent: seller, lender: mc });
  const result = await report();
  expect(result).toMatchObject({ sent: 4, returned: 4, program: { written: 1 } });
  expect(result.responses).toHaveLength(4);
  expect(result.relationships).toHaveLength(2);
  expect(result.relationships.find((pair) => pair.agent.id === String(seller))).toMatchObject({
    fromAgent: 9,
    fromMc: 10,
    agentIntent: 'yes',
    mcIntent: 'yes',
    deals: 1,
    clientNpsForAgent: 100,
    clientNpsForMc: 0,
    agentCount: 1,
    mcCount: 1,
    total: 1,
    paired: 1,
  });
  expect(result.relationships.find((pair) => pair.agent.id === String(buyer))).toMatchObject({
    fromAgent: 4,
    fromMc: 7,
    agentIntent: 'no',
    mcIntent: 'no',
    deals: 1,
    clientNpsForAgent: -100,
    total: 0,
    paired: 0,
  });
  expect(await preferredMcs(buyer)).toEqual([]);
  expect(await preferredMcs(seller)).toMatchObject([{ id: String(mc), fromAgent: 9, fromMc: 10, deals: 1 }]);
  for (const [id, overall] of [
    [buyer, -55],
    [seller, 70],
  ] as const) {
    const person = result.people.find((row) => row.id === String(id));
    expect(person).toMatchObject({ overall, clientCount: 1, partnerCount: 2 });
    await updateNPSScore('agent', String(id));
    expect((await Agent.findById(id)).npsScore).toBe(overall);
  }
  expect(result.people.find((person) => person.id === String(mc))).toMatchObject({
    clientCount: 1,
    partnerCount: 2,
    overall: 0,
  });
  for (const filters of [{ agentId: String(seller) }, { network: 'AHA_OOS' }]) {
    const scoped = await report(filters);
    expect(scoped.relationships).toHaveLength(1);
    expect(scoped.relationships[0].agent.name).toBe('Max');
    expect(scoped.people.filter((p) => p.role === 'agent').map((p) => p.name)).toEqual(['Max']);
  }
});

it('keeps decision comments available without assigning scores or manufacturing MC partnerships', async () => {
  await NPSToken.create({
    ...base,
    token: 'choice',
    recipientName: 'Taylor',
    recipientRole: 'client',
    agentNotUsed: true,
    agentFeedback: 'My previous agent was available immediately.',
    otherAgentScore: 9,
    mcNotUsed: true,
    mcFeedback: 'My first call was delayed.',
  });
  const result = await report();
  expect(result.responses).toHaveLength(1);
  expect(result.program.written).toBe(1);
  expect(result.program.themes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'Choosing an agent', review: 1 }),
      expect.objectContaining({ name: 'Choosing a lender', review: 1 }),
      expect.objectContaining({ name: 'First contact', concern: 1 }),
    ]),
  );
  expect(result.relationships).toHaveLength(0);
  for (const person of [buyer, mc]) {
    expect(result.people.find((item) => item.id === String(person))).toMatchObject({
      overall: null,
      clientCount: 0,
      partnerCount: 0,
      sources: [],
      feedbackSources: [result.responses[0].id],
    });
  }
  expect(result.people.find((item) => item.id === String(seller))).toMatchObject({
    overall: 100,
    clientCount: 1,
    feedbackSources: [],
  });
});

it('lets an agent rate only their peer when they do not know the MC', async () => {
  await NPSToken.create({
    ...base,
    token: 'peer',
    recipientName: 'Avery',
    recipientRole: 'agent',
    mcScore: null,
    otherAgentScore: 0,
  });
  const result = await report();
  expect(result.people).toHaveLength(1);
  expect(result.people[0]).toMatchObject({ name: 'Max', partnerCount: 1, partner: -100 });
  expect(result.relationships).toHaveLength(0);
});

it('keeps a contact selection with each introduced agent without generating scores or comments', async () => {
  await NPSToken.create({
    ...base,
    token: 'contact',
    recipientName: 'Taylor',
    recipientRole: 'client',
    includeAgent: true,
    agentNotUsed: true,
    agentLimitedContact: true,
    includeOtherAgent: true,
    otherAgentNotUsed: true,
    otherAgentLimitedContact: true,
    includeMc: true,
    mcScore: 10,
  });
  const result = await report();
  const [answer] = result.responses;
  expect(result).toMatchObject({
    sent: 1,
    returned: 1,
    relationships: [],
    program: { written: 0, themes: [] },
  });
  expect(answer.agent).toMatchObject({ name: 'Avery', side: 'buy', limitedContact: true });
  expect(answer.otherAgent).toMatchObject({ name: 'Max', side: 'sell', limitedContact: true });
  for (const id of [buyer, seller]) {
    expect(result.people.find((item) => item.id === String(id))).toMatchObject({
      limitedContactSources: [answer.id],
      feedbackSources: [],
      sources: [],
      overall: null,
      clientCount: 0,
    });
  }
  expect(result.people.find((item) => item.id === String(mc))).toMatchObject({
    limitedContactSources: [],
    overall: 100,
    clientCount: 1,
  });
});
