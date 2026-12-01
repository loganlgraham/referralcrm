/** @jest-environment node */
import { getVercelOidcToken } from '@vercel/functions/oidc';

import { createLiveFubClient, getFubAgentChoices, readFubAutomations } from '@/lib/server/live-fub-handoff';

jest.mock('@vercel/functions/oidc', () => ({ getVercelOidcToken: jest.fn() }));
jest.mock('@/models/inbound-referral-message', () => ({ InboundReferralMessage: {} }));

const originalFetch = global.fetch;
const originalEnv = process.env;

it('accepts an existing contact source and a preserved agent without demanding tag or lender changes', async () => {
  global.fetch = jest.fn(async () => Response.json({ personId: 123, created: false }));
  await expect(createLiveFubClient(72).resolveCustomer({ referralId: 'referral', customer: { firstName: 'Test', lastName: 'Client', name: 'Test Client', email: 'fixture@example.test', phone: '' }, allowReengagement: true, leadSource: 'AFC', operationKey: 'resolve' })).resolves.toMatchObject({ created: false });
  global.fetch = jest.fn(async () => Response.json({ previousUserId: 99, assignedUserId: 99, assignmentPreserved: true }));
  await expect(createLiveFubClient(72).assignAgent({ personId: 123, fubUserId: 72, preserveExistingAssignment: true, tags: ['AFCLead'], assignedLenderId: 6, operationKey: 'assign' })).resolves.toMatchObject({ assignedUserId: 99 });
});

it('requires AFC creation confirmation and blocks a blind resend if it is missing', async () => {
  const input = { referralId: 'referral', customer: { firstName: 'Test', lastName: 'Client', name: 'Test Client', email: 'fixture@example.test', phone: '' }, leadSource: 'AFC' as const, operationKey: 'resolve' };
  global.fetch = jest.fn(async () => Response.json({ personId: 123, created: true, source: 'Referrio' }));
  await expect(createLiveFubClient(72).resolveCustomer(input)).rejects.toMatchObject({ code: 'fub_source_unconfirmed', certainty: 'ambiguous' });
  global.fetch = jest.fn(async () => Response.json({ personId: 123, created: true, source: 'AFC' }));
  await expect(createLiveFubClient(72).resolveCustomer(input)).resolves.toMatchObject({ source: 'AFC' });
});

beforeEach(() => {
  process.env = {
    ...originalEnv,
    VERCEL_ENV: 'production',
    REFERRIO_FUB_ACCOUNT_ID: '1846967076',
    REFERRIO_INTELLIGENCE_URL: 'https://fub-intelligence-agent.vercel.app/api/integration/referrio/customer',
    REFERRIO_INTEGRATION_SECRET: 'test-only-secret',
  };
  (getVercelOidcToken as jest.Mock).mockResolvedValue(null);
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env = originalEnv;
});

it('sends the OOS tag with assignment and requires confirmation from the integration service', async () => {
  global.fetch = jest.fn(async () => Response.json({ previousUserId: 71, assignedUserId: 72, tags: ['Existing', 'OOS Referral'] }));
  const input = { personId: 123, fubUserId: 72, tags: ['OOS Referral'], operationKey: 'assign' };
  await expect(createLiveFubClient(72).assignAgent(input)).resolves.toMatchObject({ tags: ['Existing', 'OOS Referral'] });
  const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  expect(body).toMatchObject({ operation: 'assign_agent', input });
  global.fetch = jest.fn(async () => Response.json({ previousUserId: 71, assignedUserId: 72 }));
  await expect(createLiveFubClient(72).assignAgent(input)).rejects.toMatchObject({ code: 'fub_tags_unconfirmed', certainty: 'definitive' });
});

it('preserves an explicitly reported automation access restriction from the trusted service', async () => {
  global.fetch = jest.fn(async () => Response.json({
    code: 'fub_automations_restricted', error: 'Automation access is restricted.', uncertain: false,
  }, { status: 403 }));

  await expect(readFubAutomations(123, true)).rejects.toMatchObject({
    code: 'fub_automations_restricted', status: 403, certainty: 'definitive',
  });
});

it('requires confirmation of the lender as well as both OOS tags', async () => {
  const input = { personId: 123, fubUserId: 72, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'], operationKey: 'assign' };
  global.fetch = jest.fn(async () => Response.json({ assignedUserId: 72, tags: input.tags }));
  await expect(createLiveFubClient(72).assignAgent(input)).rejects.toMatchObject({ code: 'fub_lender_unconfirmed' });
  global.fetch = jest.fn(async () => Response.json({ assignedUserId: 72, assignedLenderId: 6, tags: input.tags }));
  await expect(createLiveFubClient(72).assignAgent(input)).resolves.toMatchObject({ assignedLenderId: 6 });
});

it.each([
  { status: 403, code: undefined },
  { status: 403, code: 'invalid_signature' },
  { status: 502, code: 'fub_automations_restricted' },
  { status: 401, code: 'fub_automations_restricted' },
])('does not infer automation restrictions from status $status and code $code', async ({ status, code }) => {
  global.fetch = jest.fn(async () => Response.json({ code, error: 'Unavailable', uncertain: false }, { status }));

  await expect(readFubAutomations(123, true)).rejects.toMatchObject({
    code: 'fub_handoff_incomplete', status,
  });
});

it('does not apply an automation restriction code to other handoff operations', async () => {
  global.fetch = jest.fn(async () => Response.json({
    code: 'fub_automations_restricted', error: 'Unavailable', uncertain: false,
  }, { status: 403 }));

  await expect(getFubAgentChoices()).rejects.toMatchObject({ code: 'fub_handoff_incomplete', status: 403 });
});
