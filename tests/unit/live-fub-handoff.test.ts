/** @jest-environment node */
import { getVercelOidcToken } from '@vercel/functions/oidc';
import { setTimeout as delay } from 'node:timers/promises';

import { createLiveFubClient, getFubAgentChoices, readFubAutomations, readIntakeForHandoff } from '@/lib/server/live-fub-handoff';
import { InboundReferralMessage } from '@/models/inbound-referral-message';

jest.mock('@vercel/functions/oidc', () => ({ getVercelOidcToken: jest.fn() }));
jest.mock('node:timers/promises', () => ({ setTimeout: jest.fn(async () => {}) }));
jest.mock('@/models/inbound-referral-message', () => ({ InboundReferralMessage: { findById: jest.fn() } }));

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
  jest.restoreAllMocks();
  global.fetch = originalFetch;
  process.env = originalEnv;
});

it('sends an AGIT update to the saved customer and requires confirmation of owner, fields and tag', async () => {
  const input = {
    personId: 123, route: 'AGIT' as const, expectedOwnerId: 3, customFields: { customOOSPhone: '303-555-0123' },
    confirmedFields: { customOOSFirst: 'Taylor' }, operationKey: 'test:update_contact',
  };
  const receipt = { personId: 123, assignedUserId: 3, customFields: input.customFields, tags: ['AGIT'] };
  const client = createLiveFubClient(3);
  global.fetch = jest.fn(async () => Response.json(receipt));
  await client.updateContact!(input);
  expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ operation: 'update_contact', input });
  for (const change of [{ personId: 124 }, { assignedUserId: 2 }, { customFields: {} }, { tags: ['OOS Referral'] }]) {
    global.fetch = jest.fn(async () => Response.json({ ...receipt, ...change }));
    await expect(client.updateContact!(input)).rejects.toMatchObject({ certainty: 'ambiguous', code: 'update_unconfirmed' });
  }
  global.fetch = jest.fn(async () => Response.json({ error: 'Review this customer', uncertain: false }, { status: 409 }));
  await expect(client.updateContact!(input)).rejects.toMatchObject({ certainty: 'definitive', status: 409 });
});

it.each(['AGIT', 'AHA_OOS'] as const)('requires a verified Referrio source when creating an early %s customer', async earlyRoute => {
  const input = { earlyRoute, referralId: 'referral', customer: { firstName: 'Test', lastName: 'Client', name: 'Test Client', email: 'fixture@example.test', phone: '' }, operationKey: 'resolve' };
  global.fetch = jest.fn(async () => Response.json({ personId: 123, created: true, source: 'AFC' }));
  await expect(createLiveFubClient(3).resolveCustomer(input)).rejects.toMatchObject({ code: 'fub_source_unconfirmed', certainty: 'ambiguous' });
  global.fetch = jest.fn(async () => Response.json({ personId: 123, created: true, source: 'Referrio' }));
  await expect(createLiveFubClient(3).resolveCustomer(input)).resolves.toMatchObject({ source: 'Referrio' });
});

it.each(['AHA_OOS', 'AGIT'] as const)('checks the complete tag set returned by a %s pairing after OOS intake', async route => {
  const input = { personId: 34, expectedOwnerId: 3, operationKey: 'pair', intakeRoute: 'AHA_OOS' as const,
    route, mcTag: 'JasonCr', customFields: { customOOSFirst: 'Robin' } };
  const tags = ['OOS Referral', 'AFCLead', 'JasonCr', ...(route === 'AGIT' ? ['AGIT'] : [])];
  const result = { personId: 34, assignedUserId: 3, customFields: input.customFields };
  const client = createLiveFubClient(3);
  for (const missing of tags) {
    global.fetch = jest.fn(async () => Response.json({ ...result, tags: tags.filter(tag => tag !== missing) }));
    await expect(client.updateContact!(input)).rejects.toMatchObject({ code: 'update_unconfirmed' });
  }
  global.fetch = jest.fn(async () => Response.json({ ...result, tags: ['Other', ...tags] }));
  await expect(client.updateContact!(input)).resolves.toBeUndefined();
  expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ operation: 'update_contact', input });
});

it.each([null, { referralId: 'another' }])('refuses a missing or mismatched archive for an automatic handoff', async archived => {
  global.fetch = jest.fn();
  (InboundReferralMessage.findById as jest.Mock).mockReturnValue({ lean: async () => archived });
  await expect(readIntakeForHandoff('email', 'referral', 'automatic')).rejects.toThrow(/does not match|missing/);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('discards a mismatched archive on a manual push without reading the same message from Resend', async () => {
  global.fetch = jest.fn();
  (InboundReferralMessage.findById as jest.Mock).mockReturnValue({ lean: async () => ({
    referralId: 'another', text: 'Private', fields: [{ label: 'MC', value: 'WrongM' }],
  }) });
  await expect(readIntakeForHandoff('email', 'referral', 'manual')).resolves.toBeNull();
  expect(global.fetch).not.toHaveBeenCalled();
});

it('spaces confirmed live notes apart to avoid same-second ordering ties', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(10_000);
  global.fetch = jest.fn(async () => Response.json({ created: true }));
  const client = createLiveFubClient(72);
  const input = { personId: 123, note: { key: 'intake', label: 'Intake', body: 'Body' }, operationKey: 'intake' };
  await client.addNote(input);
  let release!: () => void;
  (delay as jest.Mock).mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
  const second = client.addNote({ ...input, note: { ...input.note, key: 'mc' }, operationKey: 'mc' });
  expect(delay).toHaveBeenLastCalledWith(1100);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  release();
  await second;
  expect(global.fetch).toHaveBeenCalledTimes(2);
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

it('requires confirmation that the intended agent received a new AHA lead', async () => {
  const input = { personId: 123, fubUserId: 72, assignedLenderId: 6, tags: ['AFCLead'], operationKey: 'assign' };
  global.fetch = jest.fn(async () => Response.json({ assignedUserId: 71, assignedLenderId: 6, tags: input.tags }));
  await expect(createLiveFubClient(72).assignAgent(input)).rejects.toMatchObject({
    code: 'fub_assignment_unconfirmed', certainty: 'ambiguous',
  });
});

it('requires confirmation of the lender as well as both OOS tags', async () => {
  const input = { personId: 123, fubUserId: 72, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'], operationKey: 'assign' };
  global.fetch = jest.fn(async () => Response.json({ assignedUserId: 72, tags: input.tags }));
  await expect(createLiveFubClient(72).assignAgent(input)).rejects.toMatchObject({ code: 'fub_lender_unconfirmed' });
  global.fetch = jest.fn(async () => Response.json({ assignedUserId: 72, assignedLenderId: 6, tags: input.tags }));
  await expect(createLiveFubClient(72).assignAgent(input)).resolves.toMatchObject({ assignedLenderId: 6 });
});

it('requires the AGIT tag on the customer even when the other OOS tags and lender are confirmed', async () => {
  const input = { personId: 123, fubUserId: 72, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead', 'AGIT'], operationKey: 'assign' };
  const receipt = { assignedUserId: 72, assignedLenderId: 6, tags: ['OOS Referral', 'AFCLead'] };
  global.fetch = jest.fn(async () => Response.json(receipt));
  await expect(createLiveFubClient(72).assignAgent(input)).rejects.toMatchObject({
    code: 'fub_tags_unconfirmed', certainty: 'definitive',
  });
  receipt.tags.push('AGIT');
  await expect(createLiveFubClient(72).assignAgent(input)).resolves.toMatchObject({ tags: input.tags });
});

it('sends the MC acronym with intake fields and requires its confirmation', async () => {
  const input = { personId: 123, fields: { source: 'JasonCr' }, tags: ['JasonCr'], operationKey: 'fields' };
  global.fetch = jest.fn(async () => Response.json({ populated: [], preserved: [], tags: ['Existing', 'AFCLead', 'JasonCr'] }));
  await expect(createLiveFubClient(72).populateFields(input)).resolves.toMatchObject({ tags: ['Existing', 'AFCLead', 'JasonCr'] });
  expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ operation: 'populate_fields', input });
  global.fetch = jest.fn(async () => Response.json({ populated: [], preserved: [], tags: ['AFCLead'] }));
  await expect(createLiveFubClient(72).populateFields(input)).rejects.toMatchObject({ certainty: 'definitive', code: 'fub_tags_unconfirmed' });
  await expect(createLiveFubClient(72).populateFields({ personId: 123, fields: {}, operationKey: 'legacy-fields' })).resolves.toMatchObject({ populated: [] });
});

it('sends partner custom fields separately and requires their confirmed stored values', async () => {
  const customFields = { customMCFirst: 'Morgan', customMCEmail: 'mc@example.test', customOOSPhone: '970-555-0142' };
  const input = { personId: 123, fields: { borrowerEmail: 'borrower@example.test' }, customFields, operationKey: 'fields' };
  global.fetch = jest.fn(async () => Response.json({ populated: Object.keys(customFields), preserved: [], customFields }));

  await expect(createLiveFubClient(72).populateFields(input)).resolves.toMatchObject({ customFields });
  expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ operation: 'populate_fields', input });

  for (const receipt of [undefined, { ...customFields, customMCEmail: 'old@example.test' }]) {
    global.fetch = jest.fn(async () => Response.json({ populated: Object.keys(customFields), preserved: [], customFields: receipt }));
    await expect(createLiveFubClient(72).populateFields(input)).rejects.toMatchObject({
      certainty: 'definitive', code: 'fub_custom_fields_unconfirmed',
    });
  }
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

it('exports only the cleaned archived intake body and preserves archived field mappings', async () => {
  (InboundReferralMessage.findById as jest.Mock).mockReturnValue({ lean: jest.fn().mockResolvedValue({
    referralId: 'referral',
    from: 'intake@example.test', to: ['import@example.test'], cc: ['staff@example.test'],
    receivedAt: '2026-12-04T20:59:55.861Z', subject: 'Add Contact', attachmentNames: ['document.pdf'],
    text: 'First Name: Taylor\nNotes: Ready to buy\n\n\n[https://u123.ct.sendgrid.net/wf/open?upn=tracker]',
    fields: [{ label: 'First Name', value: 'Taylor' }],
  }) });
  global.fetch = jest.fn();
  await expect(readIntakeForHandoff('archived-id', 'referral', 'manual')).resolves.toEqual({
    fields: { 'First Name': 'Taylor' }, note: 'First Name: Taylor\nNotes: Ready to buy',
  });
  expect(global.fetch).not.toHaveBeenCalled();
});

it('cleans the older Resend intake fallback and extracts fields from HTML-only bodies', async () => {
  (InboundReferralMessage.findById as jest.Mock).mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
  global.fetch = jest.fn(async () => Response.json({ data: {
    id: 'resend-id', from: 'intake@example.test', to: ['import@example.test'], subject: 'Add Contact',
    text: '  ', html: '<p>First Name: Taylor</p><p>Source: JasonR</p><p>Notes: Ready &amp; waiting</p><img src="https://u123.ct.sendgrid.net/wf/open?upn=tracker">',
  } }));
  await expect(readIntakeForHandoff('resend-id', 'referral', 'manual')).resolves.toEqual({
    fields: { 'First Name': 'Taylor', Source: 'JasonR', Notes: 'Ready & waiting' },
    note: 'First Name: Taylor\nSource: JasonR\nNotes: Ready & waiting',
  });
});

it.each([
  ['unavailable', async () => new Response(null, { status: 404 })],
  ['timed out', async () => { throw new Error('Timeout'); }],
  ['unverified', async () => Response.json({ id: 'other-message', text: 'Source: WrongM' })],
  ['empty after cleanup', async () => Response.json({ id: 'old-email', text: '<p> </p>' })],
] as const)('allows a manual handoff to use saved details when the older email is %s', async (_, fetchEmail) => {
  (InboundReferralMessage.findById as jest.Mock).mockReturnValue({ lean: async () => null });
  global.fetch = jest.fn(fetchEmail);
  await expect(readIntakeForHandoff('old-email', 'referral', 'manual')).resolves.toBeNull();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
