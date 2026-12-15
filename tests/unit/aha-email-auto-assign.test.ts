/** @jest-environment node */
import { createHmac } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';

import { POST } from '@/app/api/inbound-email/route';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { refreshAgentSuggestion } from '@/lib/server/agent-auto-suggest';
import { manageAhaAutoAssign } from '@/lib/server/aha-auto-assign-settings';
import { autoAssignAhaEmail } from '@/lib/server/aha-email-auto-assign';
import { ensureFubAuditPlaybook } from '@/lib/server/fub-automation-start';
import { createLiveFubClient, liveFubEnabled } from '@/lib/server/live-fub-handoff';
import { sendAutoAssignedAha } from '@/lib/server/mock-fub-send';
import { ACCOUNT_OWNER_KEY, AccountOwner } from '@/models/account-owner';
import { AdminTask } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { InboundReferralMessage } from '@/models/inbound-referral-message';
import { IntelligenceAgentLink } from '@/models/intelligence-link';
import { LenderMC } from '@/models/lender';
import { FubSendAttempt } from '@/models/mock-fub';
import { Notification } from '@/models/notification';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';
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

async function receive(options: { subject?: string; text?: string; to?: string | string[]; id?: string } = {}) {
  const id = options.id ?? messageId;
  const body = JSON.stringify({ type: 'email.received', data: { email_id: id, created_at: new Date().toISOString() } });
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
  const lead = await Referral.findOne({ 'inboundEmail.messageId': messageId });
  expect(lead).toMatchObject({
    status: 'Paired', buyStatus: 'Paired', sellStatus: 'New Lead', dealSide: 'buy', agentSelectionSource: 'auto',
    sla: { lastPairedAt: expect.any(Date), timeToAssignmentHours: 0 },
    agentSuggestion: { status: 'applied', policyVersion: 'aha-auto-assign-v1', agentName: 'Ben Agent' },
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
    status: 'applied', policyVersion: 'aha-auto-assign-v1', agentName: 'Ben Agent', reasons: [],
  });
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
    if (reason === 'insufficient history') await Payment.deleteMany({});
    if (reason === 'offline') jest.mocked(liveFubEnabled).mockReturnValue(false);
    const both = ['import+aha@referrio.app', 'import+ahaoos@referrio.app'];
    const response = await receive({
      to: reason === 'mixed AHA first' ? both : reason === 'mixed OOS first' ? both.reverse() : undefined,
      text: reason === 'no contact' ? 'First: Missing' : undefined,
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
