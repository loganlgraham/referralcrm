/** @jest-environment node */
import { createHmac } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';

import { POST } from '@/app/api/inbound-email/route';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import type { RoutingFact } from '@/lib/routing-preview/types';
import { refreshAgentSuggestion } from '@/lib/server/agent-auto-suggest';
import { buildAgentRecommendations } from '@/lib/server/agent-recommendations';
import { manageAhaAutoAssign } from '@/lib/server/aha-auto-assign-settings';
import { autoAssignAhaEmail } from '@/lib/server/aha-email-auto-assign';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';
import { createLiveFubClient, liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { sendAutoAssignedAha } from '@/lib/server/mock-fub-send';
import { ACCOUNT_OWNER_KEY, AccountOwner } from '@/models/account-owner';
import { AdminTask } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { AgentRoutingProfile } from '@/models/agent-routing-profile';
import { InboundReferralMessage } from '@/models/inbound-referral-message';
import { IntelligenceAgentLink } from '@/models/intelligence-link';
import { LenderMC } from '@/models/lender';
import { FubSendAttempt } from '@/models/mock-fub';
import { Notification } from '@/models/notification';
import { Payment } from '@/models/payment';
import { Referral, type ReferralDocument } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@vercel/functions', () => ({ waitUntil: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/email', () => ({ sendTransactionalEmail: jest.fn(async () => true) }));
jest.mock('@/lib/server/gcs', () => ({ uploadEmailAttachment: jest.fn() }));
jest.mock('@/lib/server/inbound-email-ai-parser', () => ({ extractInboundEmailFieldsWithAI: async () => null }));
jest.mock('@/lib/server/referral-notes-cleanup', () => ({ cleanReferralNotes: async (text: string) => text }));
jest.mock('@/lib/server/fub-automation-start', () => ({ ensureFubAuditPlaybook: jest.fn(async () => ({ enrollmentId: 12 })) }));
jest.mock('@/lib/server/live-fub-handoff', () => ({
  ...jest.requireActual('@/lib/server/live-fub-handoff'),
  liveFubEnabled: jest.fn(),
  createLiveFubClient: jest.fn(),
}));

const client = {
  resolveCustomer: jest.fn(),
  assignAgent: jest.fn(),
  populateFields: jest.fn(async () => ({ populated: [], preserved: [] })),
  addNote: jest.fn(async () => ({ created: true })),
};
const originalEnv = process.env;
const originalFetch = global.fetch;
const owner = new Types.ObjectId();
const agent = new Types.ObjectId();
const otherAgent = new Types.ObjectId();
const messageId = 'aha-test-message';
const reviewKey = 'aha_auto_assign_fub_review';
let mongo: MongoMemoryServer;

async function addHistory(agentId: Types.ObjectId, name: string) {
  await Agent.create({ _id: agentId, name, email: agentId + '@example.com', ahaDesignation: 'AHA' });
  const history = Array.from({ length: 6 }, () => ({
    _id: new Types.ObjectId(), createdAt: new Date(Date.now() - 86400000), assignedAgent: agentId,
    borrower: { email: new Types.ObjectId() + '@example.com' }, clientType: 'Buyer', status: 'Closed',
  }));
  await Referral.collection.insertMany(history);
  await Payment.collection.insertMany(history.map(row => ({ referralId: row._id, agentId, side: 'buy', status: 'paid' })));
}

async function link(agentId: Types.ObjectId, fubUserId: number) {
  await IntelligenceAgentLink.create({
    agentId, fubUserId, organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
    audit: [{ actorId: owner, at: new Date(), action: 'link', nextPersonId: fubUserId }],
  });
}

const privateStrength: RoutingFact = {
  source: 'admin', kind: 'strength', side: 'buy', detail: 'Private review marker. Experienced with septic systems and private wells.',
};
const matchingEmail = [
  'First: Taylor', 'Last: Client', 'Email: taylor@example.com', 'Phone: 303-555-0100',
  'Zip: 80107', 'Loan Number: 12345678901', 'Source: ChrisL', 'Notes: Buyer needs help with septic systems and private wells.',
].join('\n');

async function seedProfile(agentId: Types.ObjectId, approved: RoutingFact[]) {
  await AgentRoutingProfile.create({
    _id: agentId, version: 1, bio: 'Private bio marker. I specialize in septic systems and private wells.',
    facts: approved.map(data => ({ data, reviewedBy: owner, reviewedAt: new Date(), reviewedVersion: 1 })),
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Referral.init(), AdminTask.init(), FubSendAttempt.init()]);
}, 60000);

afterAll(async () => {
  process.env = originalEnv;
  global.fetch = originalFetch;
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  process.env = {
    ...originalEnv, VERCEL_ENV: 'production', RESEND_INBOUND_SECRET: 'fake', RESEND_API_KEY: 'fake',
    OPENAI_API_KEY: '', REFERRAL_NOTIFICATION_RECIPIENTS: '',
  };
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  jest.mocked(liveFubEnabled).mockReturnValue(true);
  (createLiveFubClient as jest.Mock).mockReturnValue(client);
  client.resolveCustomer.mockResolvedValue({ personId: 123, created: true });
  client.assignAgent.mockResolvedValue({ assignedUserId: 72, previousUserId: null });
  await Promise.all([
    User.collection.insertOne({ _id: owner, role: 'admin' }),
    AccountOwner.create({ key: ACCOUNT_OWNER_KEY, ownerUserId: owner }),
    LenderMC.collection.insertOne({ name: 'Chris Leo', active: true }),
    addHistory(agent, 'Ben Agent'),
    addHistory(otherAgent, 'Alex Unmapped'),
    link(agent, 72),
  ]);
  await manageAhaAutoAssign(String(owner), true);
});

async function receive(options: { subject?: string; text?: string; to?: string | string[]; id?: string; receivedAt?: Date } = {}) {
  const id = options.id ?? messageId;
  const body = JSON.stringify({ type: 'email.received', data: { email_id: id, created_at: (options.receivedAt ?? new Date()).toISOString() } });
  global.fetch = jest.fn(async () => Response.json({
    id, from: 'test@example.com', to: Array.isArray(options.to) ? options.to : [options.to ?? 'forwarded@example.com'],
    subject: options.subject ?? 'Add Contact',
    text: options.text ?? 'First: Taylor\nLast: Client\nEmail: taylor@example.com\nPhone: 303-555-0100\nZip: 80107\nLoan Number: 12345678901\nSource: ChrisL\nNotes: Looking soon.',
  }));
  const response = await POST(new NextRequest('https://referrio.app/api/inbound-email', {
    method: 'POST', body, headers: { 'resend-signature': createHmac('sha256', 'fake').update(body).digest('hex') },
  }));
  await Promise.all(jest.mocked(waitUntil).mock.calls.map(([promise]) => promise));
  return response;
}

it('pairs a forwarded AHA email once, skips an unmapped higher rank and uses the complete AHA handoff', async () => {
  expect((await receive()).status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId }).lean<ReferralDocument>().orFail();
  expect(lead).toMatchObject({
    status: 'Paired', buyStatus: 'Paired', sellStatus: 'New Lead', dealSide: 'buy', agentSelectionSource: 'auto',
    sla: { lastPairedAt: expect.any(Date), timeToAssignmentHours: 0 },
    agentSuggestion: { status: 'applied', policyVersion: 'aha-auto-assign-v2', agentName: 'Ben Agent' },
  });
  expect(String(lead.assignedAgent)).toBe(String(agent));
  expect(String(lead.buySideAgent)).toBe(String(agent));
  expect(lead.audit).toMatchObject([{ field: 'buySideAgent', actorRole: 'system' }, { field: 'status', newValue: 'Paired' }]);
  expect(await AdminTask.distinct('ruleKey', { referralId: lead._id })).toEqual([
    'aha_add_agent_homebot', 'aha_customer_care_buyer_agent_connected', 'aha_customer_care_buyer_happy',
  ]);
  expect(await FubSendAttempt.findOne({ referralId: lead._id })).toMatchObject({
    status: 'success', route: 'AHA', selectionSource: 'auto', initiatedBy: 'inbound_email', fubUserId: 72,
  });
  expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: 72, tags: ['AFCLead'] }));
  expect(client.populateFields).toHaveBeenCalledWith(expect.objectContaining({ tags: expect.arrayContaining(['ChrisL']) }));
  expect(client.addNote).toHaveBeenCalledTimes(3);
  expect(ensureFubAuditPlaybook).toHaveBeenCalledTimes(1);
  expect(ensureFubAuditPlaybook).toHaveBeenCalledWith(expect.objectContaining({ activityRole: 'system', actorId: String(owner) }));
  expect((await receive()).status).toBe(202);
  expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
  expect(waitUntil).toHaveBeenCalledTimes(1);
  await refreshAgentSuggestion(String(lead._id));
  expect((await Referral.findById(lead._id)).agentSuggestion).toMatchObject({
    status: 'applied', policyVersion: 'aha-auto-assign-v2', agentName: 'Ben Agent', reasons: [],
  });
});

it.each(['MC note', 'approved transaction', 'Referrio closing'])(
  'uses the %s to change a new AHA email pairing without sharing private routing evidence',
  async evidence => {
    await link(otherAgent, 75);
    // A little more active work puts Ben behind Alex before matching this buyer.
    await Referral.collection.insertOne({
      borrower: { email: 'active@example.com' }, clientType: 'Buyer', createdAt: new Date(),
      status: 'Paired', assignedAgent: agent, buySideAgent: agent,
    });
    const address = '901 Private Street, Elizabeth, CO 80107';
    const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (evidence === 'MC note') await seedProfile(agent, [privateStrength]);
    if (evidence === 'approved transaction') {
      await seedProfile(agent, [{
        source: 'screenshot', kind: 'deal', side: 'buy', address, city: 'Elizabeth', state: 'CO',
        zip: '80107', date: day, price: 455000, loan: 'FHA', loanOfficer: 'Private Officer',
      }]);
    }
    if (evidence === 'Referrio closing') {
      await Payment.updateOne({ agentId: agent }, { $set: {
        closingDate: new Date(day), propertyAddress: address, propertyPostalCode: '80107', propertyCity: 'Elizabeth',
      } });
    }

    const mc = await LenderMC.findOne({ name: 'Chris Leo' });
    const baseline = await buildAgentRecommendations({
      referral: { _id: new Types.ObjectId(), org: 'AHA', ahaBucket: 'AHA', lookingInZip: '80107', lender: mc._id },
      autoAssignAha: true, mcOverride: undefined, zipOverride: null, fubPermitted: false,
    });
    const eligible = baseline.recommendations.filter(row => row.adequateHistory);
    expect(eligible.map(row => row.agentId)).toEqual([String(otherAgent), String(agent)]);
    expect(eligible[0].score).toBeGreaterThan(eligible[1].score);

    expect((await receive({ text: evidence === 'MC note' ? matchingEmail : undefined })).status).toBe(200);
    const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId }).lean<ReferralDocument>().orFail();
    expect(lead).toMatchObject({
      status: 'Paired', agentSelectionSource: 'auto',
      agentSuggestion: { status: 'applied', policyVersion: 'aha-auto-assign-v2', agentName: 'Ben Agent', reasons: [] },
    });
    expect(String(lead.assignedAgent)).toBe(String(agent));
    expect(String(lead.buySideAgent)).toBe(String(agent));
    expect(client.assignAgent).toHaveBeenCalledTimes(1);
    expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: 72, tags: ['AFCLead'] }));
    expect(client.addNote).toHaveBeenCalledTimes(3);
    const attempt = await FubSendAttempt.findOne({ referralId: lead._id }).lean();
    expect(attempt).toMatchObject({ status: 'success', route: 'AHA', fubUserId: 72 });
    const shared = JSON.stringify({
      lead, attempt, handoff: Object.values(client).map(method => method.mock.calls),
      automation: jest.mocked(ensureFubAuditPlaybook).mock.calls,
    });
    expect(shared).not.toMatch(/Private (?:review|bio) marker|901 Private Street|Private Officer|previewScore|noteMatch|breakdown/);
  },
);

it('ignores an unreviewed bio even when it matches the MC note', async () => {
  await Promise.all([link(otherAgent, 75), seedProfile(agent, [])]);
  client.assignAgent.mockResolvedValueOnce({ assignedUserId: 75, previousUserId: null });
  expect((await receive({ text: matchingEmail })).status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(String(lead.assignedAgent)).toBe(String(otherAgent));
  expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: 75 }));
});

it('leaves a delayed AHA message received before the owner enabled assignment in the manual queue', async () => {
  await seedProfile(agent, [privateStrength]);
  const receivedAt = new Date(Date.now() - 86400000);
  expect((await receive({ receivedAt, text: matchingEmail })).status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId }).lean<ReferralDocument>().orFail();
  expect(lead.status).toBe('New Lead');
  expect(lead.assignedAgent).toBeUndefined();
  expect(await AdminTask.distinct('ruleKey', { referralId: lead._id, status: 'open' })).toEqual(['assign_agent_paired']);
  expect(client.resolveCustomer).not.toHaveBeenCalled();
});

it('leaves existing pairings and open leads untouched across switch changes, new intake and webhook retries', async () => {
  const open = { id: 'old-open', text: matchingEmail.replace('taylor@', 'open@').replace('12345678901', '22345678901') };
  await manageAhaAutoAssign(String(owner), false);
  expect((await receive(open)).status).toBe(200);
  const earlier = await Referral.create({
    org: 'AHA', ahaBucket: 'AHA', clientType: 'Buyer', inboundEmail: { messageId: 'old-paired', channel: 'AHA' },
    borrower: { name: 'Earlier', email: 'earlier@example.com', phone: '303-555-0110' },
    status: 'Paired', buyStatus: 'Paired', assignedAgent: otherAgent, buySideAgent: otherAgent, agentSelectionSource: 'auto',
    agentSuggestion: { status: 'applied', agentId: otherAgent, agentName: 'Alex Unmapped', policyVersion: 'aha-auto-assign-v1' },
  });
  await InboundReferralMessage.create({ _id: 'old-paired', referralId: earlier._id });
  const previousLeads = () => Referral.collection.find({
    'inboundEmail.messageId': { $in: [open.id, 'old-paired'] },
  }).sort({ 'inboundEmail.messageId': 1 }).toArray();
  const previous = await previousLeads();
  expect(previous).toHaveLength(2);
  expect(previous[0]).toMatchObject({ status: 'New Lead' });
  expect(previous[0].assignedAgent).toBeUndefined();
  expect(previous[1].agentSuggestion.policyVersion).toBe('aha-auto-assign-v1');
  expect(client.resolveCustomer).not.toHaveBeenCalled();
  await Promise.all([link(otherAgent, 75), seedProfile(agent, [privateStrength])]);
  await manageAhaAutoAssign(String(owner), true);
  expect((await receive({ text: matchingEmail })).status).toBe(200);
  const initial = await Referral.collection.findOne({ 'inboundEmail.messageId': messageId });
  expect(String(initial?.assignedAgent)).toBe(String(agent));
  expect(initial?.agentSuggestion.policyVersion).toBe('aha-auto-assign-v2');
  expect(await previousLeads()).toEqual(previous);

  // Move the supporting experience to the other agent. None of these message
  // IDs should enter selection again, even the one received with the switch off.
  await Promise.all([
    AgentRoutingProfile.updateOne({ _id: agent }, { $set: { facts: [], version: 2 } }),
    seedProfile(otherAgent, [privateStrength]),
  ]);
  for (const delivery of [open, { id: 'old-paired' }, { text: matchingEmail }]) {
    expect((await receive(delivery)).status).toBe(202);
  }
  expect(await previousLeads()).toEqual(previous);
  expect(await Referral.collection.findOne({ 'inboundEmail.messageId': messageId })).toEqual(initial);
  expect(await Referral.countDocuments({ 'inboundEmail.messageId': { $exists: true } })).toBe(3);
  expect(await FubSendAttempt.countDocuments()).toBe(1);
  expect(client.assignAgent).toHaveBeenCalledTimes(1);
  expect(client.addNote).toHaveBeenCalledTimes(3);
  expect(ensureFubAuditPlaybook).toHaveBeenCalledTimes(1);
});

it('finishes the same send and reconciles Paired tasks when scheduling fails', async () => {
  jest.mocked(waitUntil).mockImplementationOnce(() => { throw new Error('No background worker'); });
  expect((await receive()).status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(client.assignAgent).toHaveBeenCalledTimes(1);
  expect(await AdminTask.distinct('ruleKey', { referralId: lead._id })).toContain('aha_add_agent_homebot');
});

it('pairs a seller on the sell side with just a name and phone', async () => {
  await receive({ to: 'import+aha@referrio.app', subject: 'Lead', text: 'First: Sam\nPhone: 303-555-0100\nDeal Type: Seller' });
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(lead).toMatchObject({ status: 'Paired', buyStatus: 'New Lead', sellStatus: 'Paired', dealSide: 'sell' });
  expect(String(lead.sellSideAgent)).toBe(String(agent));
  expect(lead.buySideAgent).toBeUndefined();
  expect(client.assignAgent).toHaveBeenCalledTimes(1);
});

it.each([true, false])('keeps OOS delivery to Kristen separate when AHA auto-assignment is %s', async enabled => {
  await manageAhaAutoAssign(String(owner), enabled);
  client.assignAgent.mockResolvedValueOnce({ assignedUserId: 3, previousUserId: null });
  const response = await receive({ to: 'import+ahaoos@referrio.app' });
  expect(response.status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(lead.status).toBe('New Lead');
  expect(lead.assignedAgent).toBeUndefined();
  expect(await AdminTask.distinct('ruleKey', { referralId: lead._id, status: 'open' })).toEqual(['assign_agent_paired']);
  expect(client.assignAgent).toHaveBeenCalledTimes(1);
  expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: 3, earlyRoute: 'AHA_OOS' }));
  expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
});

it.each(['off', 'preview', 'mixed AHA first', 'mixed OOS first', 'no contact', 'duplicate loan', 'competing links', 'insufficient history', 'offline'])(
  'keeps the regular New Lead task and sends nothing for %s', async reason => {
    if (reason === 'off') await manageAhaAutoAssign(String(owner), false);
    if (reason === 'preview') process.env.VERCEL_ENV = 'preview';
    if (reason === 'duplicate loan') await Referral.collection.insertOne({ loanFileNumber: '12345678901' });
    if (reason === 'competing links') await link(otherAgent, 72);
    if (reason === 'insufficient history') {
      await Promise.all([
        Payment.deleteMany({}),
        seedProfile(agent, [privateStrength, { source: 'admin', kind: 'coverage', side: 'buy', detail: '80107' }]),
      ]);
    }
    if (reason === 'offline') jest.mocked(liveFubEnabled).mockReturnValue(false);
    const both = ['import+aha@referrio.app', 'import+ahaoos@referrio.app'];
    const response = await receive({
      to: reason === 'mixed AHA first' ? both : reason === 'mixed OOS first' ? both.reverse() : undefined,
      text: reason === 'no contact' ? 'First: Missing' : reason === 'insufficient history' ? matchingEmail : undefined,
    });
    expect(response.status).toBe(200);
    const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
    expect(lead.status).toBe('New Lead');
    expect(lead.assignedAgent).toBeUndefined();
    expect(await AdminTask.distinct('ruleKey', { referralId: lead._id, status: 'open' })).toEqual(['assign_agent_paired']);
    expect(waitUntil).not.toHaveBeenCalled();
    expect(client.resolveCustomer).not.toHaveBeenCalled();
  },
);

it.each(['ambiguous', 'existing agent'])('alerts admins and keeps the saved pairing for %s', async reason => {
  if (reason === 'ambiguous') client.resolveCustomer.mockRejectedValueOnce(new Error('timeout'));
  else {
    client.resolveCustomer.mockResolvedValueOnce({ personId: 123, created: false });
    client.assignAgent.mockResolvedValueOnce({ assignedUserId: 99, previousUserId: 99, assignmentPreserved: true });
  }
  expect((await receive()).status).toBe(200);
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(lead.status).toBe('Paired');
  expect(await AdminTask.countDocuments({ referralId: lead._id, ruleKey: reviewKey, status: 'open' })).toBe(1);
  expect(await Notification.countDocuments({ referralId: lead._id, type: 'status_change' })).toBe(1);
  expect(ensureFubAuditPlaybook).not.toHaveBeenCalled();
  expect((await receive()).status).toBe(202);
  expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
});

it('protects a manual change and lets only one concurrent worker pair a new lead', async () => {
  const data = {
    org: 'AHA', ahaBucket: 'AHA', clientType: 'Buyer', inboundEmail: { channel: 'AHA', messageId },
    borrower: { name: 'Taylor', phone: '303-555-0100' },
  };
  const lead = await Referral.create(data);
  await Referral.updateOne({ _id: lead._id }, { $set: { assignedAgent: otherAgent, agentSelectionSource: 'manual' } });
  expect(await autoAssignAhaEmail(lead, false)).toBeNull();
  expect(String((await Referral.findById(lead._id)).assignedAgent)).toBe(String(otherAgent));
  const next = await Referral.create({ ...data, inboundEmail: { channel: 'AHA', messageId: 'second' } });
  await InboundReferralMessage.create({ _id: 'second', referralId: next._id, text: 'First: Taylor' });
  const results = await Promise.all([autoAssignAhaEmail(next, false), autoAssignAhaEmail(next, false)]);
  await Promise.all(jest.mocked(waitUntil).mock.calls.map(([promise]) => promise));
  expect(results.filter(result => result?.paired)).toHaveLength(1);
  expect(client.resolveCustomer).toHaveBeenCalledTimes(1);
});

it('picks the highest ranked verified agent and preserves a review task touched by an admin', async () => {
  await link(otherAgent, 75);
  client.assignAgent.mockImplementationOnce(async () => {
    await AdminTask.updateOne({ ruleKey: reviewKey }, { $set: { updatedBy: String(owner), title: 'Check in on Monday' } });
    return { assignedUserId: 75, previousUserId: null };
  });
  await receive();
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(String(lead.assignedAgent)).toBe(String(otherAgent));
  expect(client.assignAgent).toHaveBeenCalledWith(expect.objectContaining({ fubUserId: 75 }));
  expect(await AdminTask.findOne({ referralId: lead._id, ruleKey: reviewKey })).toMatchObject({ title: 'Check in on Monday' });
});

it.each(['agent designation', 'FUB account', 'switch', 'manual selection'])(
  'stops a pending automatic send after a change to the %s', async change => {
    const lead = await Referral.create({
      org: 'AHA', ahaBucket: 'AHA', clientType: 'Buyer', inboundEmail: { channel: 'AHA', messageId },
      borrower: { name: 'Taylor', phone: '303-555-0100' }, status: 'Paired', buyStatus: 'Paired',
      assignedAgent: agent, buySideAgent: agent, agentSelectionSource: 'auto',
    });
    if (change === 'agent designation') await Agent.updateOne({ _id: agent }, { $set: { ahaDesignation: 'AHA_OOS' } });
    if (change === 'FUB account') await IntelligenceAgentLink.updateOne({ agentId: agent }, {
      $set: { fubUserId: 81 }, $push: { audit: { actorId: owner, at: new Date(), action: 'correct', nextPersonId: 81 } },
    });
    if (change === 'switch') await manageAhaAutoAssign(String(owner), false);
    if (change === 'manual selection') await Referral.updateOne({ _id: lead._id }, { $set: { agentSelectionSource: 'manual' } });
    expect(await sendAutoAssignedAha({
      referralId: String(lead._id), messageId, ownerId: String(owner), agentId: String(agent), fubUserId: 72,
    })).toMatchObject({ ok: false, code: 'approval_changed' });
    expect(client.resolveCustomer).not.toHaveBeenCalled();
  },
);
