import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

import { createMockFubSteps } from '@/lib/fub/mock-fub-journal';
import type { MockFubClient } from '@/lib/fub/mock-fub-orchestrator';
import { VERIFIED_FUB_ACCOUNT_ID } from '@/lib/intelligence/access-control';
import { createLiveFubClient } from '@/lib/server/live-fub-handoff';
import { approveMockFubSend, readMockFubApprovalPreview } from '@/lib/server/mock-fub-send';
import { Agent } from '@/models/agent';
import { IntelligenceLink } from '@/models/intelligence-link';
import { LenderMC } from '@/models/lender';
import { FubSendAttempt } from '@/models/mock-fub';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/live-fub-handoff', () => ({
  ...jest.requireActual<object>('@/lib/server/live-fub-handoff'),
  liveFubEnabled: () => true,
  getFubAgentChoices: async () => [{ id: 3, name: 'Kristen Truong' }],
  createLiveFubClient: jest.fn(),
}));
jest.setTimeout(60_000);

const originalEnv = process.env;
const originalFetch = global.fetch;
let mongo: MongoMemoryServer;

beforeAll(async () => {
  process.env = { ...originalEnv, VERCEL_ENV: 'test', OPENAI_API_KEY: '', RESEND_API_KEY: 'test-only' };
  global.fetch = jest.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('legacy-fub-test'));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  global.fetch = originalFetch;
  process.env = originalEnv;
});

it('finishes a partial manual OOS push on the same customer after the original email expires', async () => {
  const [admin, agent, lender] = await Promise.all([
    User.create({ username: 'admin', email: 'admin@example.test', role: 'admin', passwordHash: 'unused' }),
    Agent.create({ name: 'Sam Smith', email: 'sam@example.test', phone: '303-555-0101', ahaDesignation: 'AHA_OOS' }),
    LenderMC.create({ name: 'Karim Lababidi', email: 'karim@example.test', phone: '303-555-0102' }),
  ]);
  const referral = await Referral.create({
    org: 'AHA', clientType: 'Buyer', status: 'Paired', assignedAgent: agent._id, agentSelectionSource: 'manual', lender: lender._id,
    borrower: { name: 'Taylor Reed', email: 'taylor@example.test', phone: '303-555-0100' },
    inboundEmail: { messageId: 'expired', channel: 'AHA_OOS' }, initialNotes: 'MC: Karim Lababidi (source: KarimL)',
    borrowerCurrentAddress: '100 Main St', estPurchasePriceCents: 42500000, loanFileNumber: '12345678901',
    notes: [
      { authorName: 'Sam Smith', authorRole: 'agent', content: 'Tour on Friday' },
      { authorName: 'Admin', authorRole: 'admin', content: 'Internal only', hiddenFromAgent: true },
    ],
  });
  const referralId = String(referral._id);
  const actor = { referralId, actorId: String(admin._id) };
  const preview = await readMockFubApprovalPreview(actor);
  if (!preview.ok) throw new Error(preview.message);
  const { approvalKey } = preview.preview;
  // The previous attempt created the link after approval, before the admin retried.
  const steps = createMockFubSteps('aha-production', referralId);
  Object.assign(steps[0], { status: 'succeeded', attempts: 1, result: { personId: 42, created: true } });
  Object.assign(steps[1], { status: 'succeeded', attempts: 1, result: { assignedUserId: 3 } });
  Object.assign(steps[2], { status: 'failed', attempts: 1, errorCode: 'intake_unavailable' });
  await FubSendAttempt.create({
    ...actor, approvalKey, fixtureRunId: 'aha-production', status: 'partial_failure', steps, approvedAt: new Date(),
    route: 'AHA_OOS', customerName: 'Taylor Reed', selectedAgentId: agent._id, selectedAgentName: agent.name,
    selectionSource: 'manual', fubUserId: 3, personId: 42,
  });
  await IntelligenceLink.create({
    organization: 'AHA', fubAccountId: VERIFIED_FUB_ACCOUNT_ID, referralId, participantKey: 'borrower', fubPersonId: 42,
  });
  const client = {
    resolveCustomer: jest.fn<MockFubClient['resolveCustomer']>(),
    assignAgent: jest.fn<MockFubClient['assignAgent']>(),
    populateFields: jest.fn<MockFubClient['populateFields']>().mockResolvedValue({ populated: [], preserved: [] }),
    addNote: jest.fn<MockFubClient['addNote']>().mockResolvedValue({ created: true }),
  };
  jest.mocked(createLiveFubClient).mockReturnValue(client);
  await expect(approveMockFubSend({ ...actor, approvalKey })).resolves.toMatchObject({
    ok: true, result: { status: 'success', recovered: true, personId: 42 },
  });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith('https://api.resend.com/emails/receiving/expired', expect.anything());
  expect(client.resolveCustomer).not.toHaveBeenCalled();
  expect(client.assignAgent).not.toHaveBeenCalled();
  expect(client.populateFields).toHaveBeenCalledTimes(1);
  expect(client.populateFields.mock.calls[0][0]).toMatchObject({
    personId: 42, tags: ['KarimL'],
    fields: { estimatedPurchasePrice: '425000', referrioBorrowerCurrentAddress: '100 Main St', referrioLoanFileNumber: '12345678901' },
    customFields: {
      customMCFirst: 'Karim', customMCLast: 'Lababidi', customMCEmail: lender.email, customMCPhone: lender.phone,
      customOOSFirst: 'Sam', customOOSLast: 'Smith', customOOSEmail: agent.email, customOOSPhone: agent.phone,
    },
  });
  const notes = client.addNote.mock.calls.map(([input]) => input);
  expect(notes).toMatchObject([
    { personId: 42, note: { referralUrl: `https://referrio.app/referrals/${referralId}`, body: expect.stringContaining('$425,000') } },
    { personId: 42, note: { body: expect.stringContaining(lender.email) } },
    { personId: 42, note: { body: expect.stringContaining('Tour on Friday') } },
  ]);
  expect(notes[0].note.body).toContain('100 Main St');
  expect(JSON.stringify([client.populateFields.mock.calls, notes])).not.toContain('Internal only');
  expect(await FubSendAttempt.findOne({ referralId }).lean()).toMatchObject({ status: 'success', personId: 42 });
});
