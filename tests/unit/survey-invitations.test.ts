/** @jest-environment node */
import mongoose, { Types } from 'mongoose';

import { MongoMemoryServer } from 'mongodb-memory-server';
import { GET, POST, PATCH } from '@/app/api/referrals/[id]/surveys/route';
import { GET as preferredMcs } from '@/app/api/referrals/[id]/preferred-mcs/route';
import { requireAdmin } from '@/lib/auth';
import { sendTransactionalEmail } from '@/lib/email';
import { surveyOptions } from '@/lib/server/survey-options';
import { publicQuestions, type Invitation } from '@/lib/server/survey-response';
import { surveyPrompts } from '@/lib/survey-questions';
import type { SurveyDeal } from '@/lib/survey-invitations';
import { Activity } from '@/models/activity';
import { AdminTask } from '@/models/admin-task';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { NPSToken } from '@/models/nps-token';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/email', () => ({
  isTransactionalEmailConfigured: () => true,
  sendTransactionalEmail: jest.fn(),
}));

const mail = jest.mocked(sendTransactionalEmail);
const adminId = new Types.ObjectId();
const agent = { _id: new Types.ObjectId(), name: 'Ava Agent', email: 'ava@example.com' };
const mc = { _id: new Types.ObjectId(), name: 'Max Consultant', email: 'max@example.com' };
const client = { name: 'Riley Client', email: 'riley@example.com' };
const referralId = new Types.ObjectId();
const paymentId = new Types.ObjectId();
const ctx = { params: { id: String(referralId) } };
const endpoint = `http://localhost/api/referrals/${referralId}/surveys`;
const request = (data: object) => new Request(endpoint, { method: 'POST', body: JSON.stringify(data) });

async function deals(): Promise<SurveyDeal[]> {
  const response = await GET(new Request(endpoint), ctx);
  expect(response.status).toBe(200);
  return (await response.json()).deals;
}

async function send(recipients: object[]) {
  const [deal] = await deals();
  return POST(request({ recipients, dealId: deal.id, version: deal.version }), ctx);
}

let database: MongoMemoryServer;
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await NPSToken.init();
  await Agent.collection.insertOne(agent);
  await LenderMC.collection.insertOne(mc);
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

beforeEach(async () => {
  mail.mockReset().mockResolvedValue(true);
  (requireAdmin as jest.Mock).mockResolvedValue({ user: { id: adminId.toString(), role: 'admin' } });
  await Promise.all([NPSToken.deleteMany({}), Activity.deleteMany({}), Payment.deleteMany({}), Referral.deleteMany({}), AdminTask.deleteMany({})]);
  await AdminTask.create({
    referralId, paymentId, title: 'Send surveys', ruleKey: 'send_surveys', cycleKey: String(paymentId), createdBy: 'system',
  });
  await Referral.collection.insertOne({
    _id: referralId, assignedAgent: agent._id, lender: mc._id, borrower: client,
    clientType: 'Buyer', status: 'Closed', origin: 'admin',
  });
  await Payment.collection.insertOne({
    _id: paymentId, referralId, agentId: agent._id, usedAssignedAgent: true,
    usedAfcAtClosing: true, side: 'buy', status: 'paid',
  });
});

it('requires admin access for history, skip and delivery', async () => {
  (requireAdmin as jest.Mock).mockRejectedValue({ status: 403 });
  for (const handler of [GET, PATCH, POST]) expect((await handler(request({}), ctx)).status).toBe(403);
  expect(mail).not.toHaveBeenCalled();
});

it('sends independent partner links and one selected client survey with a separate link-free copy', async () => {
  const emailDraft = { subject: 'How did it go?', body: 'Hi Riley,\n\nThanks <team>!\nOne more line.' };
  const result = await send([
    { role: 'agent' }, { role: 'mc' },
    { role: 'client', includeAgent: false, includeMc: true, cc: ['TEAM@example.com', 'team@example.com'], emailDraft },
  ]);
  expect(result.status).toBe(200);
  const invitations = await NPSToken.find({}).lean();
  expect(invitations).toHaveLength(3);
  expect(invitations).toEqual(expect.arrayContaining([
    expect.objectContaining({ recipientRole: 'agent', includeAgent: false, includeMc: true }),
    expect.objectContaining({ recipientRole: 'mc', includeAgent: true, includeMc: false }),
    expect.objectContaining({ recipientRole: 'client', includeAgent: false, includeMc: true }),
  ]));
  const payload = await result.json();
  expect(mail).toHaveBeenCalledTimes(4);
  for (const invite of invitations) {
    expect(JSON.stringify(payload)).not.toContain(invite.token);
    const delivery = mail.mock.calls.find(([message]) => message.to[0] === invite.recipientEmail)?.[0];
    expect(delivery?.text).toContain('/nps/survey?token=' + invite.token);
    if (invite.recipientRole === 'client') {
      expect(delivery?.subject).toBe(emailDraft.subject);
      expect(delivery?.text).toContain(emailDraft.body);
      expect(delivery?.html).toContain('Thanks &lt;team&gt;!<br>One more line.');
      expect(delivery?.html).not.toContain('<img');
      expect(delivery?.text).not.toContain('Sent by Referrio');
    } else {
      expect(delivery?.html).toContain('alt="Referrio"');
      expect(delivery?.text).not.toContain('Thanks <team>!');
    }
    expect(delivery?.cc).toBeUndefined();
  }
  expect(mail.mock.calls[2][0].text).not.toContain(agent.name);
  const copy = mail.mock.calls[3][0];
  expect(copy.to).toEqual(['team@example.com']);
  expect(copy.text).toContain(emailDraft.body);
  expect(copy.html).not.toContain('<img');
  expect(copy.text + copy.html).not.toContain('token=');
  expect(await Activity.countDocuments()).toBe(3);
  expect(await AdminTask.findOne()).toMatchObject({ status: 'completed', completedBy: String(adminId) });
});

it('rejects an empty draft, a header injection or a stale shared note before sending any email', async () => {
  for (const emailDraft of [
    { subject: 'Hello', body: '   ' },
    { subject: 'Hello\r\nCc: test@example.com', body: 'How did it go?' },
    { subject: 'Hello', body: 'x'.repeat(3001) },
  ]) {
    expect((await send([{ role: 'agent' }, { role: 'client', emailDraft }])).status).toBe(400);
  }
  const [deal] = await deals();
  const stale = { recipients: [{ role: 'client' }], dealId: deal.id, version: deal.version, note: 'Old text' };
  expect((await POST(request(stale), ctx)).status).toBe(400);
  expect(mail).not.toHaveBeenCalled();
});

it('uses distinct defaults after a closing and a terminated contract', async () => {
  await send([{ role: 'client', includeAgent: false }]);
  expect(mail.mock.calls[0][0].text).toContain('closing day');
  expect(mail.mock.calls[0][0].text).not.toContain(agent.name);
  await NPSToken.deleteMany({});
  await Payment.updateOne({}, { $set: { status: 'terminated' } });
  await send([{ role: 'client' }, { role: 'agent' }]);
  expect(mail.mock.calls[1][0].text).toContain('while you were under contract');
  expect(mail.mock.calls[2][0].text).toContain('the contract didn’t close');
  expect(mail.mock.calls[1][0].subject).not.toContain('Congratulations');
});

it('resends only by explicit selection, keeps the original link after failure and blocks completed responses', async () => {
  await send([{ role: 'client' }]);
  const original = await NPSToken.findOne();
  expect((await send([{ role: 'client' }])).status).toBe(409);
  mail.mockResolvedValueOnce(false);
  const retry = [{ role: 'client', resend: true }];
  expect((await (await send(retry)).json()).results[0].sent).toBe(false);
  expect(await NPSToken.findOne()).toMatchObject({ token: original.token, sendCount: 1 });
  expect((await send(retry)).status).toBe(200);
  expect(await NPSToken.findOne({ token: original.token })).toBeNull();
  expect(await NPSToken.findOne()).toMatchObject({ sendCount: 2 });
  await NPSToken.updateOne({}, { $set: { submitted: true, submittedAt: new Date() } });
  expect((await send(retry)).status).toBe(409);
  expect(mail).toHaveBeenCalledTimes(3);
});

it('prevents concurrent first sends, duplicate roles, arbitrary address overrides and stale approvals', async () => {
  const [deal] = await deals();
  const data = { dealId: deal.id, version: deal.version, recipients: [{ role: 'client' }] };
  await Promise.all([POST(request(data), ctx), POST(request(data), ctx)]);
  expect((await POST(request(data), ctx)).status).toBe(409);
  expect((await send([{ role: 'agent' }, { role: 'agent' }])).status).toBe(400);
  expect((await send([{ role: 'mc', email: 'other@example.com' }])).status).toBe(400);
  expect((await send([{ role: 'mc', includeMc: true }])).status).toBe(409);
  expect(mail).toHaveBeenCalledTimes(1);
});

it('can skip and restore a deal without sending messages', async () => {
  async function setSkip(skip: boolean) {
    const [deal] = await deals();
    return PATCH(request({ dealId: deal.id, version: deal.version, skip }), ctx);
  }
  expect((await setSkip(true)).status).toBe(200);
  expect(await AdminTask.findOne()).toMatchObject({ status: 'dismissed' });
  expect((await deals())[0].skippedAt).toBeTruthy();
  expect((await send([{ role: 'agent' }])).status).toBe(409);
  expect((await setSkip(false)).status).toBe(200);
  expect(await AdminTask.findOne()).toMatchObject({ status: 'open' });
  expect((await deals())[0].skippedAt).toBeNull();
  expect(mail).not.toHaveBeenCalled();
});

it('supports lost referrals without a deal and excludes agent introductions', async () => {
  await Payment.deleteMany({});
  await Referral.updateOne({}, { $set: { status: 'Lost' } });
  const [lost] = await deals();
  expect(lost.outcome).toBe('unsuccessful');
  await send([{ role: 'client' }]);
  expect(mail.mock.calls[0][0].subject).not.toContain('Congratulations');
  expect(mail.mock.calls[0][0].text).toContain('the next step easier');
  expect(await AdminTask.findOne()).toMatchObject({ status: 'open' });
  expect(await NPSToken.findOne()).toMatchObject({ paymentId: null, outcome: 'unsuccessful' });
  await Referral.updateOne({}, { $set: { origin: 'agent' } });
  expect(await deals()).toEqual([]);
});

it('respects the side, actual participants, final financing, AGIT exclusion and outcome', () => {
  const referral = { _id: referralId, assignedAgent: agent, lender: mc, borrower: client };
  const payment = { _id: paymentId, status: 'closed', usedAssignedAgent: true, usedAfc: true };
  const [sell, outsideLender, outsideAgent, terminated] = surveyOptions(referral, [
    { ...payment, side: 'sell' },
    { ...payment, usedAfcAtClosing: false },
    { ...payment, usedAssignedAgent: false },
    { ...payment, status: 'terminated' },
    { ...payment, status: 'under_contract' },
  ], []);
  expect(sell.deal.recipients).toEqual([expect.objectContaining({ role: 'client', includeAgent: true, includeMc: false })]);
  expect(outsideAgent.deal.agentNotUsed).toBe(true);
  expect(outsideLender.deal.mcNotUsed).toBe(true);
  for (const option of [outsideAgent, outsideLender]) {
    expect(option.deal.recipients).toEqual([expect.objectContaining({ role: 'client', includeAgent: true, includeMc: true })]);
  }
  expect(terminated.deal.outcome).toBe('unsuccessful');
  expect(surveyOptions({ ...referral, assignedAgent: { ...agent, ahaDesignation: 'AGIT' } }, [payment], [])).toEqual([]);
});

it('retains a narrower client rating selection on resend, unless the admin changes it', async () => {
  expect((await send([{ role: 'client', includeAgent: false, includeMc: false }])).status).toBe(409);
  await send([{ role: 'client', includeAgent: false }]);
  expect((await deals())[0].recipients[2]).toMatchObject({ includeAgent: false, includeMc: true });
  await send([{ role: 'client', resend: true }]);
  expect(await NPSToken.findOne()).toMatchObject({ includeAgent: false, includeMc: true });
  await send([{ role: 'client', resend: true, includeAgent: true, includeMc: false }]);
  expect(await NPSToken.findOne()).toMatchObject({ includeAgent: true, includeMc: false });
  await Payment.updateOne({}, { $set: { usedAfcAtClosing: false } });
  expect((await send([{ role: 'client', resend: true, includeMc: true }])).status).toBe(200);
  expect(await NPSToken.findOne()).toMatchObject({ includeMc: true, mcNotUsed: true });
});

const listingAgent = { _id: new Types.ObjectId(), email: 'lena@example.org', name: 'Lena Example' };
async function addSale(sameAgent = false) {
  const seller = sameAgent ? agent : listingAgent;
  const saleId = new Types.ObjectId();
  await Agent.collection.updateOne({ _id: seller._id }, { $setOnInsert: seller }, { upsert: true });
  await Referral.updateOne({}, { $set: { clientType: 'Both', buySideAgent: agent._id, sellSideAgent: seller._id } });
  await Payment.collection.insertOne({
    _id: saleId, referralId, agentId: seller._id, side: 'sell', usedAssignedAgent: true, status: 'closed',
  });
  await AdminTask.create({ referralId, paymentId: saleId, title: 'Send surveys', ruleKey: 'send_surveys',
    cycleKey: String(saleId), createdBy: 'system' });
  return saleId;
}

it('sends one combined invitation per person and attributes the other agent without allowing self-ratings', async () => {
  const saleId = await addSale();
  const options = await deals();
  expect(options).toHaveLength(1);
  const [combined] = options;
  expect(combined.otherPaymentId).toBe(String(saleId));
  const roles = ['agent', 'otherAgent', 'mc', 'client'];
  expect(combined.recipients.map((row) => row.role)).toEqual(roles);
  expect((await send([{ role: 'otherAgent', includeOtherAgent: true }])).status).toBe(409);
  const selected = roles.map((role) => ({ role }));
  const result = await send(selected);
  expect(result.status).toBe(200);
  expect((await result.json()).results.every((row: { sent: boolean }) => row.sent)).toBe(true);
  expect(await NPSToken.countDocuments({ otherPaymentId: saleId })).toBe(4);
  expect(await AdminTask.countDocuments({ status: 'completed' })).toBe(2);
  expect(mail.mock.calls.map(([message]) => message.to[0])).toEqual([agent.email, listingAgent.email, mc.email, client.email]);
  const questions = async (email: string) => {
    const invite = await NPSToken.findOne({ recipientEmail: email }).lean<Invitation>();
    return publicQuestions(invite)!;
  };
  const buyer = await questions(agent.email);
  const seller = await questions(listingAgent.email);
  expect(buyer.agentName).toBeUndefined();
  expect(buyer).toMatchObject({ recipientRole: 'agent', otherAgentName: listingAgent.name, mcName: mc.name });
  expect(seller.otherAgentName).toBeUndefined();
  expect(seller).toMatchObject({ recipientRole: 'agent', agentName: agent.name, mcName: mc.name });
  const consultant = await questions(mc.email);
  expect(consultant).toMatchObject({ agentName: agent.name, otherAgentName: listingAgent.name });
  expect(consultant.mcName).toBeUndefined();
  expect(await questions(client.email)).toMatchObject({
    agentName: agent.name, otherAgentName: listingAgent.name, mcName: mc.name, agentSide: 'buy', otherAgentSide: 'sell',
  });
  expect((await deals())).toHaveLength(1);
  expect((await send(selected)).status).toBe(409);
  await send([{ role: 'client', resend: true, includeAgent: false, includeMc: false }]);
  const onlySeller = await questions(client.email);
  expect(onlySeller.otherAgentName).toBe(listingAgent.name);
  expect(onlySeller.agentName).toBeUndefined();
  expect(onlySeller.mcName).toBeUndefined();
  expect(mail.mock.calls[4][0].text).not.toContain(agent.name);
});

it('deduplicates the same agent across both deals and updates both task records when skipping or restoring', async () => {
  await addSale(true);
  const [combined] = await deals();
  expect(combined.agentSide).toBe('both');
  expect(combined.recipients.map((row) => row.role)).toEqual(['agent', 'mc', 'client']);
  expect(combined.recipients[0]).toMatchObject({ includeAgent: false, includeOtherAgent: false, includeMc: true });
  for (const skip of [true, false]) {
    const [deal] = await deals();
    const response = await PATCH(request({ dealId: deal.id, version: deal.version, skip }), ctx);
    expect(response.status).toBe(200);
    expect(await deals()).toHaveLength(1);
    expect(await AdminTask.countDocuments({ status: skip ? 'dismissed' : 'open' })).toBe(2);
  }
});

it('keeps existing single-side links tied to that closing if the second side closes later', async () => {
  await send([{ role: 'client' }]);
  await addSale();
  const options = await deals();
  expect(options).toHaveLength(2);
  expect(options.find((row) => row.id === String(paymentId))?.recipients[2].sentAt).toBeTruthy();
  expect(options.every((row) => !row.otherPaymentId)).toBe(true);
});

it('asks just the client for decision feedback when neither introduced professional closed', async () => {
  await Payment.updateOne({}, { $set: { usedAssignedAgent: false, usedAfcAtClosing: false, agentAttribution: 'OUTSIDE_AGENT' } });
  const [option] = await deals();
  expect(option.recipients.map((row) => row.role)).toEqual(['client']);
  expect((await send([{ role: 'agent' }])).status).toBe(409);
  await send([{ role: 'client' }]);
  const invite = await NPSToken.findOne().lean<Invitation>();
  const prompts = surveyPrompts(publicQuestions(invite)!);
  expect(prompts.agent).toBeNull();
  expect(prompts.mc).toBeNull();
  expect(prompts.agentFeedback).toContain(agent.name);
  expect(prompts.mcFeedback).toContain(mc.name);
  expect(mail.mock.calls[0][0].text).not.toContain('letting us be part of your closing');
});

it('handles failures one recipient at a time and does not send copies for failed invitations', async () => {
  mail.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const response = await send([
    { role: 'agent', cc: ['agentcopy@example.com'] }, { role: 'client', cc: ['clientcopy@example.com'] },
  ]);
  const { results } = await response.json();
  expect(results).toMatchObject([{ sent: false }, { sent: true, failedCopies: ['clientcopy@example.com'] }]);
  expect(mail).toHaveBeenCalledTimes(3);
  expect(mail.mock.calls.map(([message]) => message.to[0])).not.toContain('agentcopy@example.com');
  expect(await NPSToken.countDocuments()).toBe(1);
  expect((await deals())[0].recipients[0].sentAt).toBeNull();
  expect(await AdminTask.findOne()).toMatchObject({ status: 'open' });
  await send([{ role: 'agent' }]);
  expect(await AdminTask.findOne()).toMatchObject({ status: 'completed' });
});

it('recognizes old survey history and replaces only an unanswered legacy link on resend', async () => {
  const original = {
    token: 'old-link', type: 'agent', paymentId, referralId, recipientName: client.name, recipientEmail: client.email,
    targetId: agent._id, expiresAt: new Date(Date.now() + 60000),
  };
  await NPSToken.create(original);
  expect((await send([{ role: 'client' }])).status).toBe(409);
  expect((await send([{ role: 'client', resend: true }])).status).toBe(200);
  expect(await NPSToken.findOne()).toMatchObject({ type: 'survey', includeAgent: true, includeMc: false });
  expect(await NPSToken.countDocuments()).toBe(1);
  expect(await NPSToken.findOne({ token: original.token })).toBeNull();
});

it('shows only admins the active MCs with strong mutual closing ratings and two recent yes answers', async () => {
  const getSuggestions = () => preferredMcs(new Request(endpoint), ctx);
  (requireAdmin as jest.Mock).mockRejectedValueOnce({ status: 403 });
  expect((await getSuggestions()).status).toBe(403);
  expect((await getSuggestions()).status).toBe(404);
  await Referral.updateOne({}, { $set: { origin: 'agent', buySideAgent: agent._id } });
  const [inactive, tentative, oneWay, lower] = await LenderMC.create(
    ['inactive', 'tentative', 'oneWay', 'lower'].map((name) => ({
      name, email: name + '@example.com', active: name !== 'inactive',
    })),
  );
  const entry = (mcId: Types.ObjectId, role: 'agent' | 'mc', value = 10, willingness = 'yes', day = 1) => ({
    token: String(new Types.ObjectId()), referralId: new Types.ObjectId(),
    paymentId: day === 1 ? paymentId : new Types.ObjectId(),
    type: 'survey', agentId: agent._id, mcId, recipientRole: role, recipientName: 'Private name',
    recipientEmail: 'private@example.com', outcome: 'closed', submitted: true, willingness,
    submittedAt: new Date(Date.UTC(2026, 10, day)), expiresAt: new Date(),
    feedback: 'Private notes', [role === 'agent' ? 'mcScore' : 'agentScore']: value,
  });
  await NPSToken.insertMany([
    entry(mc._id, 'agent', 8), entry(mc._id, 'agent', 10, 'yes', 2), entry(mc._id, 'mc'),
    { ...entry(mc._id, 'mc', 0, 'no', 3), outcome: 'unsuccessful' },
    entry(inactive._id, 'agent'), entry(inactive._id, 'mc'),
    entry(tentative._id, 'agent'), entry(tentative._id, 'mc'), entry(tentative._id, 'mc', 10, 'maybe', 2),
    entry(oneWay._id, 'agent'), entry(lower._id, 'agent', 8), entry(lower._id, 'mc'),
  ]);
  const result = await getSuggestions();
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({
    agentId: String(agent._id),
    suggestions: [{ id: String(mc._id), name: mc.name, fromAgent: 9, fromMc: 10, agentCount: 2, mcCount: 1, deals: 2 }],
  });
  expect(mail).not.toHaveBeenCalled();
  expect((await Referral.findById(referralId)).lender).toEqual(mc._id);
});
