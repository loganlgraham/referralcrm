/**
 * Real-application fixture for email intake, Paired and manual pushes to mock FUB.
 * It always creates memory Mongo, verifies the live target, and drives Next.js
 * through a browser. No live Follow Up Boss client exists in this process.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import { chromium, expect, type Browser, type Page } from '@playwright/test';
import bcrypt from 'bcryptjs';
import mongoose, { Types } from 'mongoose';
import { encode } from 'next-auth/jwt';

import { connectMongo } from '../src/lib/mongoose';
import { VERIFIED_FUB_ACCOUNT_ID, VERIFIED_FUB_DOMAIN } from '../src/lib/intelligence/access-control';
import type { FubReferralRoute } from '../src/lib/referral-routing';
import { confirmedHandoff } from '../src/lib/server/fub-confirmed-handoffs';
import { sendNewOosIntakeToFub } from '../src/lib/server/mock-fub-send';
import { Agent } from '../src/models/agent';
import { InboundReferralMessage } from '../src/models/inbound-referral-message';
import { IntelligenceAccess, IntelligenceAgentLink, IntelligenceLink } from '../src/models/intelligence-link';
import { LenderMC } from '../src/models/lender';
import { MockFubPerson, MockFubSendAttempt } from '../src/models/mock-fub';
import { Referral } from '../src/models/referral';
import { User } from '../src/models/user';

type FixtureReferral = {
  id: string;
  name: string;
};

type ScenarioResult = {
  id: string;
  title: string;
  ok: boolean;
  detail: string;
};

const port = Number(process.env.PAIRED_FUB_FIXTURE_PORT ?? 4188);
const baseUrl = `http://127.0.0.1:${port}`;
const fixtureRunId = process.env.FUB_FIXTURE_RUN_ID ?? 'paired-fub-missing-run';
const configuredMongoUri = process.env.MONGODB_URI ?? '';
const databaseName = configuredMongoUri
  ? new URL(configuredMongoUri).pathname.replace(/^\//u, '')
  : '';
const adminEmail = 'paired-fub-admin@example.com';
const adminPassword = 'Fixture-only-password-266!';

async function waitForApp(child: ChildProcess, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Next.js exited before the fixture opened (code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(`${baseUrl}/login`);
      if (response.status < 500) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Timed out waiting for the fixture Next.js app.');
}

async function authenticateAdmin(page: Page, adminId: Types.ObjectId): Promise<void> {
  const secret = process.env.NEXTAUTH_SECRET as string;
  const token = await encode({
    secret,
    maxAge: 60 * 60,
    token: {
      sub: String(adminId),
      name: 'Fixture Admin',
      email: adminEmail,
      role: 'admin',
    },
  });
  await page.context().addCookies([
    {
      name: 'next-auth.session-token',
      value: token,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  await page.goto(`${baseUrl}/dashboard`);
  await page.waitForURL(/\/dashboard\/?$/u, { timeout: 30_000 });
}

async function moveToPaired(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Move to Paired' }).click();
}

function communicationCard(page: Page) {
  return page.getByRole('region', { name: 'Customer communication' });
}

const earlyOptions = {
  AHA_OOS: 'AHA OOS Kristen Truong',
  AGIT: 'AGIT Kristen Truong',
  AHA: 'AHA Logan Graham, broker',
} satisfies Record<FubReferralRoute, string>;

async function earlyPushDialog(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Which type of agent will handle this referral?' });
  const options = dialog.getByRole('radio');
  await expect(options).toHaveCount(3);
  for (const [index, name] of Object.values(earlyOptions).entries()) {
    await expect(options.nth(index)).toHaveAccessibleName(name);
    await expect(options.nth(index)).not.toBeChecked();
  }
  await expect(dialog.getByRole('button', { name: 'Push to FUB' })).toBeDisabled();
  return dialog;
}

async function pushFromCard(page: Page, referralId: string, choice?: FubReferralRoute) {
  await page.goto(`${baseUrl}/referrals/${referralId}`);
  const card = communicationCard(page);
  const open = card.getByRole('link', { name: 'Open in FUB' });
  const push = card.getByRole('button', { name: 'Push to FUB', exact: true });
  await expect(push).toBeEnabled({ timeout: 30_000 });
  await expect(open).toHaveCount(0);
  await push.click();
  if (choice) {
    const dialog = await earlyPushDialog(page);
    await dialog.getByRole('radio', { name: earlyOptions[choice] }).check();
    await dialog.getByRole('button', { name: 'Push to FUB' }).click();
  }
  await expect(card.getByRole('button', { name: 'Sent to FUB' })).toBeDisabled({ timeout: 30_000 });
  const person = await MockFubPerson.findOne({ fixtureRunId, referralId: new Types.ObjectId(referralId) }).orFail();
  await expect(open).toHaveAttribute('href', `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${person.personId}`);
  await expect(open).toHaveAttribute('target', '_blank');
  await expect(open).toHaveAttribute('rel', /noopener/u);
  return person;
}

async function createReferral(input: {
  suffix: string;
  name: string;
  assignedAgentId?: Types.ObjectId;
  lenderId?: Types.ObjectId;
  status?: 'New Lead' | 'Active Lead' | 'Closed';
  selectionSource?: 'auto' | 'manual';
  bucket?: 'AHA' | 'AHA_OOS';
}): Promise<FixtureReferral> {
  const document = await Referral.create({
    source: 'FixtureSource',
    clientType: 'Buyer',
    borrower: {
      firstName: input.name.split(' ')[0],
      lastName: input.name.split(' ').slice(1).join(' '),
      name: input.name,
      email: `${input.suffix}@fixture.example`,
      phone: `303-555-${input.suffix.padStart(4, '0').slice(-4)}`,
    },
    lookingInZip: '80014',
    lookingInZips: ['80014', '80231'],
    borrowerCurrentAddress: '3190 South Vaughn Way, Aurora, CO 80014',
    stageOnTransfer: 'Pre-approved',
    loanType: 'Conventional',
    loanFileNumber: `PAIR-FUB-${input.suffix}`,
    org: 'AHA',
    ahaBucket: input.bucket ?? 'AHA',
    inboundEmail: {
      messageId: `fixture-${input.suffix}`,
      channel: input.bucket ?? 'AHA',
      routeHint: input.bucket === 'AHA_OOS' ? 'ahaoos' : 'aha',
    },
    assignedAgent: input.assignedAgentId,
    buySideAgent: input.assignedAgentId,
    lender: input.lenderId,
    notes: [
      { authorName: 'Fixture Admin', authorRole: 'admin', content: 'Call in the morning.' },
      { authorName: 'Fixture Admin', authorRole: 'admin', content: 'Private test note.', hiddenFromAgent: true },
    ],
    agentSelectionSource: input.selectionSource ?? (input.assignedAgentId ? 'manual' : null),
    status: input.status ?? 'New Lead',
    buyStatus: input.status ?? 'New Lead',
    sellStatus: 'New Lead',
  });
  return { id: String(document._id), name: input.name };
}

async function seedFixture(): Promise<{
  adminId: Types.ObjectId;
  referrals: Record<string, FixtureReferral>;
}> {
  const passwordHash = await bcrypt.hash(adminPassword, 10);
  const admin = await User.create({
    name: 'Fixture Admin',
    username: 'paired-fub-admin',
    email: adminEmail,
    role: 'admin',
    passwordHash,
  });
  await IntelligenceAccess.create({
    organization: 'AHA',
    fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
    userId: admin._id,
    createdBy: admin._id,
  });
  const lender = await LenderMC.create({
    name: 'Fixture Consultant',
    email: 'consultant@fixture.example',
    phone: '303-555-0115',
  });
  const [suggested, manual, ambiguousOther, unmapped, oos, agit] = await Agent.create([
    {
      name: 'Suggested Agent',
      email: 'suggested-agent@fixture.example',
      phone: '303-555-0111',
      active: true,
      ahaDesignation: 'AHA',
    },
    {
      name: 'Manual Override Agent',
      email: 'manual-agent@fixture.example',
      phone: '303-555-0112',
      active: true,
      ahaDesignation: 'AHA',
    },
    {
      name: 'Ambiguous Other Agent',
      email: 'ambiguous-agent@fixture.example',
      phone: '303-555-0113',
      active: true,
      ahaDesignation: 'AHA',
    },
    {
      name: 'Unmapped Agent',
      email: 'unmapped-agent@fixture.example',
      phone: '303-555-0114',
      active: true,
      ahaDesignation: 'AHA',
    },
    {
      name: 'Out of State Agent',
      email: 'oos@fixture.example',
      phone: '303-555-0117',
      ahaDesignation: 'AHA_OOS',
    },
    {
      name: 'AGIT Agent',
      email: 'agit@fixture.example',
      phone: '303-555-0116',
      ahaDesignation: 'AGIT',
    },
  ]);

  const audit = (nextPersonId: number) => [
    {
      actorId: admin._id,
      at: new Date(),
      action: 'link',
      previousPersonId: null,
      nextPersonId,
    },
  ];
  await IntelligenceAgentLink.create([
    {
      organization: 'AHA',
      fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
      agentId: manual._id,
      fubUserId: 71,
      audit: audit(71),
    },
    {
      organization: 'AHA',
      fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
      agentId: suggested._id,
      fubUserId: 72,
      audit: audit(72),
    },
    {
      organization: 'AHA',
      fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
      agentId: ambiguousOther._id,
      fubUserId: 72,
      audit: audit(72),
    },
  ]);

  const entries = await Promise.all([
    createReferral({
      suffix: '1001',
      name: 'Weston Fixture',
      assignedAgentId: manual._id,
      lenderId: lender._id,
    }),
    createReferral({
      suffix: '1002',
      name: 'Missing Mapping',
      assignedAgentId: unmapped._id,
    }),
    createReferral({
      suffix: '1003',
      name: 'Partial Recovery',
      assignedAgentId: manual._id,
    }),
    createReferral({
      suffix: '1004',
      name: 'Ambiguous Timeout',
      assignedAgentId: manual._id,
    }),
    createReferral({
      suffix: '1005',
      name: 'Ordinary Reload',
      assignedAgentId: manual._id,
    }),
    createReferral({
      suffix: '1006',
      name: 'Mobile Fixture',
      assignedAgentId: manual._id,
      status: 'Active Lead',
      bucket: 'AHA_OOS',
    }),
    createReferral({
      suffix: '1007',
      name: 'OOS Fixture',
      assignedAgentId: oos._id,
    }),
    createReferral({
      suffix: '1008',
      name: 'Duplicate Approval',
      assignedAgentId: manual._id,
    }),
    createReferral({
      suffix: '1009',
      name: 'No Assignment',
    }),
    createReferral({
      suffix: '1010',
      name: 'AGIT Fixture',
      assignedAgentId: agit._id,
    }),
    createReferral({
      suffix: '1011',
      name: 'Closed Fixture',
      assignedAgentId: manual._id,
      status: 'Closed',
    }),
    createReferral({
      suffix: '1012',
      name: 'Mobile Pairing',
      assignedAgentId: manual._id,
    }),
  ]);
  const keys = [
    'weston',
    'missing',
    'partial',
    'timeout',
    'ordinary',
    'mobile',
    'oos',
    'duplicate',
    'unassigned',
    'agit',
    'closed',
    'mobilePairing',
  ];
  const referrals = Object.fromEntries(keys.map((key, index) => [key, entries[index]]));

  await IntelligenceLink.create({
    organization: 'AHA',
    fubAccountId: VERIFIED_FUB_ACCOUNT_ID,
    referralId: new Types.ObjectId(referrals.weston.id),
    participantKey: 'borrower',
    fubPersonId: 38620,
    audit: audit(38620),
  });
  await MockFubPerson.create({
    fixtureRunId,
    personId: 38620,
    referralId: new Types.ObjectId(referrals.weston.id),
    firstName: 'Weston',
    lastName: 'Fixture',
    email: 'weston-preserved@fixture.example',
    phone: '303-555-3862',
    assignedUserId: 44,
    fields: { referrioSource: 'Preserve this populated value' },
    notes: [],
    operationKeys: [],
  });

  return { adminId: admin._id, referrals };
}

async function statusPost(page: Page, referralId: string): Promise<number> {
  return page.evaluate(async ({ id }) => {
    const response = await fetch(`/api/referrals/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Paired',
        side: 'buy',
        source: 'referral_detail',
      }),
    });
    return response.status;
  }, { id: referralId });
}

async function approvalPost(page: Page, referralId: string, key: string) {
  return page.evaluate(async ({ id, approvalKey }) => {
    const response = await fetch(`/api/referrals/${id}/fub-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvalKey }),
    });
    return { status: response.status, body: await response.json() };
  }, { id: referralId, approvalKey: key });
}

async function approvalKey(page: Page, referralId: string): Promise<string> {
  return page.evaluate(async ({ id }) => {
    const response = await fetch(`/api/referrals/${id}/fub-send`, {
      cache: 'no-store',
    });
    const body = await response.json();
    if (!response.ok || typeof body.approvalKey !== 'string') {
      throw new Error(body.error ?? 'Fixture approval key was unavailable.');
    }
    return body.approvalKey;
  }, { id: referralId });
}

async function verifyEarlyHandoffs(page: Page, results: ScenarioResult[]) {
  const card = communicationCard(page);
  const update = card.getByRole('button', { name: 'Update FUB' });
  const sent = card.getByRole('button', { name: 'Sent to FUB' });
  const open = card.getByRole('link', { name: 'Open in FUB' });
  const [lender, aha, oos, agit] = await Promise.all([
    LenderMC.findOne({ email: 'consultant@fixture.example' }).orFail(),
    Agent.findOne({ email: 'manual-agent@fixture.example' }).orFail(),
    Agent.findOne({ email: 'oos@fixture.example' }).orFail(),
    Agent.findOne({ email: 'agit@fixture.example' }).orFail(),
  ]);
  const mcFields = {
    customMCFirst: 'Fixture',
    customMCLast: 'Consultant',
    customMCEmail: lender.email,
    customMCPhone: lender.phone,
  };

  for (const [index, choice] of (['AHA_OOS', 'AGIT', 'AHA'] as const).entries()) {
    const suffix = String(1100 + index);
    const { id } = await createReferral({ suffix, name: `Early ${choice}` });
    // AHA-channel customers remain available for manual delivery only at intake.
    await sendNewOosIntakeToFub({ referralId: id, messageId: `fixture-${suffix}` });
    expect(await MockFubSendAttempt.countDocuments({ fixtureRunId, referralId: id })).toBe(0);
    const first = await pushFromCard(page, id, choice);
    const initial = await Referral.findById(id).orFail();
    const tags = choice === 'AHA' ? ['AFCLead'] : ['OOS Referral', 'AFCLead'];
    if (choice === 'AGIT') tags.push('AGIT');
    expect(initial.assignedAgent).toBeFalsy();
    expect(initial.buySideAgent).toBeFalsy();
    expect(initial.ahaBucket).toBe('AHA');
    expect(initial.inboundEmail.channel).toBe('AHA');
    expect(initial.status).toBe('New Lead');
    expect(first.assignedUserId).toBe(choice === 'AHA' ? 2 : 3);
    expect(first.assignedLenderId).toBe(6);
    expect(first.source).toBe(choice === 'AHA' ? 'AFC' : 'Referrio');
    expect([...first.tags].sort()).toEqual([...tags].sort());
    expect(first.automationEnrollments).toHaveLength(0);
    expect(Object.keys(first.fields).filter(key => /^custom(MC|OOS)/u.test(key))).toHaveLength(0);
    expect(first.notes).toHaveLength(2);
    const notes = first.notes.map((note: { body: string }) => note.body).join('\n');
    expect(notes).toContain('Call in the morning.');
    expect(notes).not.toMatch(/Private test note|has not been provided/u);
    const routeLabel = choice === 'AHA_OOS' ? 'OOS' : choice;
    await expect(card).toContainText(routeLabel);
    const identity = { fixtureRunId, referralId: new Types.ObjectId(id), personId: first.personId };
    const getPerson = () => MockFubPerson.findOne(identity).orFail();
    const getHandoff = async () => confirmedHandoff(
      await MockFubSendAttempt.findOne(identity).lean<Parameters<typeof confirmedHandoff>[0]>().orFail(),
    );
    const initialHandoff = await getHandoff();
    if (choice === 'AHA') expect(initialHandoff).toBeNull();
    else expect(initialHandoff).toMatchObject({ personId: first.personId, agentId: 3 });
    const addContacts = async (changes: { assignedAgent?: Types.ObjectId; lender?: Types.ObjectId }) => {
      await Referral.updateOne({ _id: id }, { $set: {
        ...changes,
        ...(changes.assignedAgent ? { buySideAgent: changes.assignedAgent } : {}),
      } });
      await page.reload();
      await expect(update).toBeEnabled();
      await expect(open).toHaveAttribute('href', `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${first.personId}`);
    };
    const applyUpdate = async () => {
      await update.click();
      await expect(sent).toBeDisabled();
      return getPerson();
    };

    if (choice === 'AHA') {
      await addContacts({ assignedAgent: aha._id, lender: lender._id });
      await moveToPaired(page);
      await expect(page.getByRole('button', { name: 'Paired (current stage)' })).toBeVisible();
      await expect(sent).toBeDisabled();
      const paired = await getPerson();
      expect(paired.assignedUserId).toBe(71);
      expect(paired.automationEnrollments).toHaveLength(1);
      expect(await statusPost(page, id)).toBe(200);
    } else {
      const agent = choice === 'AGIT' ? agit : oos;
      if (choice === 'AHA_OOS') {
        await addContacts({ lender: lender._id });
        await expect(card).toContainText(/mortgage consultant/iu);
        const withMC = await applyUpdate();
        expect(withMC.fields).toMatchObject(mcFields);
        expect(withMC.fields.customOOSFirst).toBeUndefined();
      } else {
        // An AGIT update must restore a removed route tag and preserve unrelated FUB tags.
        await MockFubPerson.updateOne(identity, { $set: { tags: ['Existing', 'AFCLead', 'OOS Referral'] } });
        tags.push('Existing');
      }
      await addContacts({ assignedAgent: agent._id });
      await expect(card).toContainText(routeLabel);
      const withAgent = await applyUpdate();
      expect(withAgent.fields).toMatchObject({
        customOOSFirst: choice === 'AGIT' ? 'AGIT' : 'Out',
        customOOSLast: choice === 'AGIT' ? 'Agent' : 'of State Agent',
        customOOSPhone: agent.phone,
        customOOSEmail: agent.email,
      });
      if (choice === 'AGIT') {
        expect([...withAgent.tags].sort()).toEqual([...tags].sort());
        expect(withAgent.fields.customMCFirst).toBeUndefined();
        await addContacts({ lender: lender._id });
        await applyUpdate();
      }
    }

    await page.reload();
    await expect(sent).toBeDisabled();
    await expect(open).toHaveAttribute('href', `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${first.personId}`);
    const final = await getPerson();
    expect(await MockFubPerson.countDocuments({ fixtureRunId, referralId: id })).toBe(1);
    expect(final.fields).toMatchObject(mcFields);
    expect(final.source).toBe(first.source);
    expect(final.assignedUserId).toBe(choice === 'AHA' ? 71 : 3);
    expect([...final.tags].sort()).toEqual([...tags].sort());
    expect(final.automationEnrollments).toHaveLength(choice === 'AHA' ? 1 : 0);
    if (choice === 'AHA') expect(await getHandoff()).toMatchObject({ personId: first.personId, agentId: 71 });
    else expect(await getHandoff()).toEqual(initialHandoff);
    expect(final.notes).toHaveLength(3);
    expect(new Set(final.notes.map((note: { key: string }) => note.key)).size).toBe(3);
    expect(final.notes.some((note: { body: string }) => note.body.includes(lender.email))).toBe(true);
    const referral = await Referral.findById(id).orFail();
    expect(referral.status).toBe(choice === 'AHA' ? 'Paired' : 'New Lead');
    results.push({
      id: `early-${choice.toLowerCase()}`,
      title: `Early ${routeLabel} send and follow-up on one FUB customer`,
      ok: true,
      detail: `owner=${first.assignedUserId}→${final.assignedUserId} notes=${final.notes.length} playbooks=${final.automationEnrollments.length}`,
    });
  }

  for (const issue of ['designation', 'owner'] as const) {
    const { id } = await createReferral({ suffix: issue === 'designation' ? '1103' : '1104', name: `Review ${issue}` });
    const first = await pushFromCard(page, id, issue === 'designation' ? 'AGIT' : 'AHA');
    const nextAgent = issue === 'designation' ? oos : aha;
    if (issue === 'owner') await MockFubPerson.updateOne({ _id: first._id }, { $set: { assignedUserId: 44 } });
    await Referral.updateOne({ _id: id }, { $set: { assignedAgent: nextAgent._id, buySideAgent: nextAgent._id } });
    await page.reload();
    await expect(update).toBeVisible();
    if (await update.isEnabled()) await update.click();
    await expect(card).toContainText(/review|check the existing contact details and owner/iu);
    await expect(open).toBeVisible();
    const current = await MockFubPerson.findById(first._id).orFail();
    expect(current.assignedUserId).toBe(issue === 'owner' ? 44 : 3);
    expect(current.tags).toEqual(first.tags);
    expect(current.notes).toHaveLength(first.notes.length);
    expect(current.automationEnrollments).toHaveLength(0);
    results.push({
      id: `changed-${issue}`,
      title: `Changed ${issue} requires review before updating the FUB customer`,
      ok: true,
      detail: `owner=${current.assignedUserId} tags=${current.tags.join(',')}`,
    });
  }
}

async function createOosIntake(suffix: string, lenderId?: Types.ObjectId) {
  const messageId = `fixture-${suffix}`;
  const { id } = await createReferral({ suffix, name: `Imported Customer${suffix}`, bucket: 'AHA_OOS', lenderId });
  await InboundReferralMessage.create({
    _id: messageId,
    referralId: new Types.ObjectId(id),
    to: ['import+ahaoos@referrio.app'],
    subject: 'AHA Out of State Agent Needed',
    text: 'MC: FixtureC\nNotes: Original OOS intake.',
    fields: [{ label: 'mc', value: 'FixtureC' }],
  });
  return { referralId: id, messageId };
}

async function verifyOosImports(page: Page, results: ScenarioResult[]) {
  const card = communicationCard(page);
  const link = card.getByRole('link', { name: 'Open in FUB' });
  const sent = card.getByRole('button', { name: 'Sent to FUB' });
  const [consultant, oos, agit, aha] = await Promise.all([
    LenderMC.findOne({ email: 'consultant@fixture.example' }).orFail(),
    Agent.findOne({ email: 'oos@fixture.example' }).orFail(),
    Agent.findOne({ email: 'agit@fixture.example' }).orFail(),
    Agent.findOne({ email: 'manual-agent@fixture.example' }).orFail(),
  ]);
  const initialTags = ['AFCLead', 'FixtureC', 'OOS Referral'];
  for (const [index, agent] of [oos, agit, aha].entries()) {
    const route = agent.ahaDesignation;
    const input = await createOosIntake(String(1200 + index), consultant._id);
    const id = input.referralId;
    const identity = { fixtureRunId, referralId: new Types.ObjectId(id) };
    await sendNewOosIntakeToFub(input);
    await sendNewOosIntakeToFub(input);
    const [initial, referral, savedLink] = await Promise.all([
      MockFubPerson.findOne(identity).orFail(),
      Referral.findById(id).orFail(),
      IntelligenceLink.findOne({ referralId: identity.referralId, participantKey: 'borrower' }).orFail(),
    ]);
    expect(savedLink.fubPersonId).toBe(initial.personId);
    expect(savedLink.audit).toHaveLength(1);
    expect(savedLink.audit[0].initiatedBy).toBe('inbound_email');
    expect(savedLink.audit[0].actorId).toBeNull();
    expect(referral.status).toBe('New Lead');
    expect(referral.assignedAgent).toBeFalsy();
    expect(referral.buySideAgent).toBeFalsy();
    expect(initial.assignedUserId).toBe(3);
    expect(initial.source).toBe('Referrio');
    expect(initial.assignedLenderId).toBe(6);
    expect([...initial.tags].sort()).toEqual(initialTags);
    expect(initial.fields.customMCEmail).toBe(consultant.email);
    expect(Object.keys(initial.fields).some(key => key.startsWith('customOOS'))).toBe(false);
    expect(initial.notes).toHaveLength(3);
    expect(initial.notes[0].body).toContain('Original OOS intake.');
    expect(initial.automationEnrollments).toHaveLength(0);
    await page.goto(`${baseUrl}/referrals/${id}`);
    const href = `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${initial.personId}`;
    await expect(link).toHaveAttribute('href', href);
    await expect(sent).toBeDisabled();
    await expect(card).toContainText(/waiting for OOS agent/iu);

    // Simulate tags edited in FUB after intake, including an unrelated tag to preserve.
    await MockFubPerson.updateOne(identity, { $set: { tags: ['Existing'] } });
    await Referral.updateOne({ _id: id }, { $set: {
      assignedAgent: agent._id, buySideAgent: agent._id, agentSelectionSource: 'manual',
    } });
    await page.reload();
    await expect(link).toHaveAttribute('href', href);
    const [paired] = await Promise.all([
      page.waitForResponse(response => response.url().endsWith(`/api/referrals/${id}/status`) && response.request().method() === 'POST'),
      moveToPaired(page),
    ]);
    expect(paired.status()).toBe(200);
    const body = await paired.json();
    expect(body.status).toBe('Paired');
    expect(body.pairedHandoff.sent).toBe(route !== 'AHA');
    await expect(page.getByRole('button', { name: 'Paired (current stage)' })).toBeVisible();
    await page.reload();
    await expect(link).toHaveAttribute('href', href);
    const [final, count, attempt] = await Promise.all([
      MockFubPerson.findOne({ ...identity, personId: initial.personId }).orFail(),
      MockFubPerson.countDocuments(identity),
      MockFubSendAttempt.findOne(identity).orFail(),
    ]);
    expect(count).toBe(1);
    expect(attempt.initiatedBy).toBe('inbound_email');
    expect(attempt.actorId).toBeNull();
    expect(attempt.steps.every((step: { attempts: number }) => step.attempts === 1)).toBe(true);
    expect(final.assignedUserId).toBe(3);
    expect(final.source).toBe('Referrio');
    expect(final.notes.map((note: { key: string }) => note.key)).toEqual(initial.notes.map((note: { key: string }) => note.key));
    expect(final.automationEnrollments).toHaveLength(0);
    if (route === 'AHA') {
      await expect(card).toContainText(/manual review/iu);
      await expect(card.getByRole('button', { name: 'Update FUB' })).toBeDisabled();
      expect(final.tags).toEqual(['Existing']);
      expect(final.fields).toEqual(initial.fields);
      expect(final.operationKeys).toEqual(initial.operationKeys);
    } else {
      await expect(sent).toBeDisabled();
      if (route === 'AGIT') await expect(card).toContainText('AGIT');
      expect([...final.tags].sort()).toEqual([...initialTags, 'Existing', ...(route === 'AGIT' ? ['AGIT'] : [])].sort());
      expect(final.fields).toMatchObject({
        ...initial.fields,
        customOOSFirst: route === 'AGIT' ? 'AGIT' : 'Out',
        customOOSLast: route === 'AGIT' ? 'Agent' : 'of State Agent',
        customOOSEmail: agent.email,
        customOOSPhone: agent.phone,
      });
    }
    results.push({
      id: `oos-import-${route.toLowerCase()}`,
      title: `Automatic OOS intake then ${route} pairing on the same FUB customer`,
      ok: true,
      detail: `owner=${final.assignedUserId} tags=${final.tags.join(',')} review=${route === 'AHA'}`,
    });
  }

  // Inject a failure in the intake worker only. The app can then retry the interrupted step.
  const interrupted = await createOosIntake('1203');
  const previous = process.env.FUB_MOCK_SCENARIOS;
  process.env.FUB_MOCK_SCENARIOS = JSON.stringify({
    [interrupted.referralId]: { operation: 'populate_fields', mode: 'definitive_once' },
  });
  try {
    await sendNewOosIntakeToFub(interrupted);
  } finally {
    if (previous === undefined) delete process.env.FUB_MOCK_SCENARIOS;
    else process.env.FUB_MOCK_SCENARIOS = previous;
  }
  const identity = { fixtureRunId, referralId: new Types.ObjectId(interrupted.referralId) };
  const partial = await MockFubSendAttempt.findOne(identity).orFail();
  expect(partial.status).toBe('partial_failure');
  await page.goto(`${baseUrl}/referrals/${interrupted.referralId}`);
  await expect(link).toHaveAttribute('href', `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/${partial.personId}`);
  await card.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(sent).toBeDisabled();
  const [recovered, customer] = await Promise.all([
    MockFubSendAttempt.findOne(identity).orFail(),
    MockFubPerson.findOne({ ...identity, personId: partial.personId }).orFail(),
  ]);
  expect(recovered.status).toBe('success');
  expect(recovered.steps.map((step: { attempts: number }) => step.attempts)).toEqual([1, 1, 2, 1]);
  expect(customer.assignedUserId).toBe(3);
  expect([...customer.tags].sort()).toEqual(initialTags);
  expect(customer.notes).toHaveLength(2);
  expect(customer.notes[0].body).toContain('Original OOS intake.');
  results.push({
    id: 'oos-import-retry',
    title: 'Retry from Customer Communication finishes an interrupted OOS import without a new customer or agent',
    ok: true,
    detail: `owner=${customer.assignedUserId} tags=${customer.tags.join(',')} notes=${customer.notes.length}`,
  });
}

async function runBrowserFlow(
  browser: Browser,
  adminId: Types.ObjectId,
  referrals: Record<string, FixtureReferral>,
): Promise<ScenarioResult[]> {
  const results: ScenarioResult[] = [];
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  // Verify the actual new-tab behavior while keeping the browser off live FUB.
  await desktop.route('https://*.followupboss.com/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<title>Mock FUB record</title>' }),
  );
  const page = await desktop.newPage();
  await authenticateAdmin(page, adminId);

  await page.goto(`${baseUrl}/referrals/${referrals.weston.id}`);
  const card = communicationCard(page);
  const open = card.getByRole('link', { name: 'Open in FUB' });
  const existingUrl = `https://${VERIFIED_FUB_DOMAIN}.followupboss.com/2/people/view/38620`;
  await expect(open).toHaveAttribute('href', existingUrl, { timeout: 30_000 });
  await expect(card.getByRole('button', { name: 'Push to FUB' })).toBeEnabled();
  const [newTab] = await Promise.all([desktop.waitForEvent('page'), open.click()]);
  await expect(newTab).toHaveURL(existingUrl);
  await expect(newTab).toHaveTitle('Mock FUB record');
  await newTab.close();
  await expect(page).toHaveURL(`${baseUrl}/referrals/${referrals.weston.id}`);
  await moveToPaired(page);
  await page.getByRole('heading', { name: 'Confirm Paired → FUB' }).waitFor();
  const selectedManual =
    (await page.getByText('Manual Override Agent', { exact: true }).count()) > 0 &&
    (await page.getByText('Manual override', { exact: true }).count()) > 0;
  const desktopFits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.getByRole('button', { name: 'Pair and send to FUB' }).click();
  await page.getByText('Paired saved and sent to Follow Up Boss.').waitFor();
  await expect(card.getByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  await expect(page.getByText('Send to Follow Up Boss', { exact: true })).toHaveCount(0);
  await page.screenshot({
    path: '/tmp/paired-fub-desktop.png',
    fullPage: true,
  });
  const westonAttempt = await MockFubSendAttempt.findOne({
    fixtureRunId,
    referralId: new Types.ObjectId(referrals.weston.id),
  }).lean<Record<string, any> | null>();
  const westonLink = await IntelligenceLink.findOne({
    referralId: new Types.ObjectId(referrals.weston.id),
    participantKey: 'borrower',
  }).lean<{ fubPersonId?: number } | null>();
  const westonPerson = await MockFubPerson.findOne({
    fixtureRunId,
    personId: 38620,
  }).lean<Record<string, any> | null>();
  results.push({
    id: 'manual-existing-link',
    title: 'Existing FUB link opens in a new tab and reengagement keeps the current agent',
    ok:
      selectedManual &&
      desktopFits &&
      westonAttempt?.status === 'success' &&
      westonLink?.fubPersonId === 38620 &&
      westonPerson?.fields?.referrioSource === 'Preserve this populated value' &&
      westonPerson?.assignedUserId === 44 &&
      westonPerson?.notes?.length === 1 &&
      westonPerson.notes[0].label === 'Reengaged with AFC' &&
      westonPerson.automationEnrollments.length === 0,
    detail: `status=${westonAttempt?.status} person=${westonLink?.fubPersonId} assigned=${westonPerson?.assignedUserId}`,
  });

  await statusPost(page, referrals.duplicate.id);
  const duplicateApprovalKey = await approvalKey(page, referrals.duplicate.id);
  const duplicateResponses = await Promise.all([
    approvalPost(page, referrals.duplicate.id, duplicateApprovalKey),
    approvalPost(page, referrals.duplicate.id, duplicateApprovalKey),
  ]);
  const attemptAfterDuplicate = await MockFubSendAttempt.findOne({
    fixtureRunId,
    referralId: new Types.ObjectId(referrals.duplicate.id),
  }).lean<Record<string, any> | null>();
  results.push({
    id: 'duplicate-approval',
    title: 'Double-click and repeated approval dedupe',
    ok:
      duplicateResponses.every((response) =>
        ['running', 'success'].includes(response.body.status),
      ) &&
      attemptAfterDuplicate?.status === 'success' &&
      attemptAfterDuplicate?.steps?.every((step: { attempts?: number }) => step.attempts === 1),
    detail: `responses=${duplicateResponses.map((response) => response.body.status).join(',')} attempts=${attemptAfterDuplicate?.steps?.map((step: { attempts?: number }) => step.attempts).join(',')}`,
  });

  await page.goto(`${baseUrl}/referrals/${referrals.missing.id}`);
  await expect(card).toContainText('Verify the Follow Up Boss account for Unmapped Agent');
  await expect(card.getByRole('button', { name: 'Push to FUB' })).toBeDisabled();
  await moveToPaired(page);
  await page.getByText(/does not have a verified FUB user mapping/u).waitFor();
  await page.getByRole('button', { name: 'Move to Paired only' }).click();
  await page.getByText('Referral status updated').waitFor();
  results.push({
    id: 'missing-mapping',
    title: 'Missing mapping blocks send',
    ok:
      (await MockFubSendAttempt.countDocuments({
        fixtureRunId,
        referralId: new Types.ObjectId(referrals.missing.id),
      })) === 0,
    detail: 'Paired without a mock send attempt',
  });

  await page.goto(`${baseUrl}/referrals/${referrals.partial.id}`);
  await moveToPaired(page);
  await page.getByRole('button', { name: 'Pair and send to FUB' }).click();
  await page.getByText(/The FUB send is incomplete/u).waitFor();
  await expect(open).toBeVisible();
  await card.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  const partialAttempt = await MockFubSendAttempt.findOne({
    fixtureRunId,
    referralId: new Types.ObjectId(referrals.partial.id),
  }).lean<Record<string, any> | null>();
  results.push({
    id: 'partial-retry',
    title: 'Partial failure retries only the failed step',
    ok:
      partialAttempt?.status === 'success' &&
      partialAttempt?.steps?.map((step: { attempts?: number }) => step.attempts).join(',') ===
        '1,1,2,1,1',
    detail: `status=${partialAttempt?.status} attempts=${partialAttempt?.steps?.map((step: { attempts?: number }) => step.attempts).join(',')}`,
  });

  await page.goto(`${baseUrl}/referrals/${referrals.timeout.id}`);
  await moveToPaired(page);
  await page.getByRole('button', { name: 'Pair and send to FUB' }).click();
  await page.getByText(/The FUB result is uncertain/u).waitFor();
  const timeoutApprovalKey = await approvalKey(page, referrals.timeout.id);
  const timeoutRetry = await approvalPost(
    page,
    referrals.timeout.id,
    timeoutApprovalKey,
  );
  const timeoutAttempt = await MockFubSendAttempt.findOne({
    fixtureRunId,
    referralId: new Types.ObjectId(referrals.timeout.id),
  }).lean<Record<string, any> | null>();
  results.push({
    id: 'ambiguous-timeout',
    title: 'Timeout blocks blind resend',
    ok:
      timeoutRetry.body.status === 'ambiguous' &&
      timeoutAttempt?.steps?.find((step: { name?: string }) => step.name === 'assign_agent')
        ?.attempts === 1,
    detail: `retry=${timeoutRetry.body.status} assignmentAttempts=${timeoutAttempt?.steps?.find((step: { name?: string }) => step.name === 'assign_agent')?.attempts}`,
  });

  await page.goto(`${baseUrl}/referrals/${referrals.ordinary.id}`);
  await page.reload();
  const ordinaryStatus = await statusPost(page, referrals.ordinary.id);
  results.push({
    id: 'ordinary-paired',
    title: 'Reload and ordinary Paired update never approve',
    ok:
      ordinaryStatus === 200 &&
      (await MockFubSendAttempt.countDocuments({
        fixtureRunId,
        referralId: new Types.ObjectId(referrals.ordinary.id),
      })) === 0,
    detail: `statusApi=${ordinaryStatus} attempts=0`,
  });

  for (const key of ['oos', 'agit'] as const) {
    const referralId = referrals[key].id;
    const person = await pushFromCard(page, referralId);
    const expected = key === 'agit' ? ['OOS Referral', 'AFCLead', 'AGIT'] : ['OOS Referral', 'AFCLead'];
    expect([...person.tags].sort()).toEqual(expected.sort());
    expect(person.assignedUserId).toBe(3);
    if (key === 'agit') {
      expect(person.fields).toMatchObject({
        customOOSFirst: 'AGIT',
        customOOSLast: 'Agent',
        customOOSEmail: 'agit@fixture.example',
        customOOSPhone: '303-555-0116',
      });
    }
    expect(person.automationEnrollments).toHaveLength(0);
    expect(person.notes).toHaveLength(2);
    expect((await Referral.findById(referralId).orFail()).status).toBe('New Lead');
    await moveToPaired(page);
    await expect(page.getByRole('button', { name: 'Paired (current stage)' })).toBeVisible();
    await page.reload();
    await expect(card.getByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
    await expect(open).toBeVisible();
    const attempt = await MockFubSendAttempt.findOne({ fixtureRunId, referralId }).orFail();
    results.push({
      id: `manual-${key}`,
      title: `Manual ${key.toUpperCase()} handoff before pairing uses the assigned agent's designation`,
      ok: attempt.steps.every((step: { attempts: number }) => step.attempts === 1) &&
        await MockFubSendAttempt.countDocuments({ fixtureRunId, referralId }) === 1,
      detail: `assignee=${person.assignedUserId} tags=${person.tags.join(',')}`,
    });
  }

  const closed = await pushFromCard(page, referrals.closed.id);
  const closedReferral = await Referral.findById(referrals.closed.id).orFail();
  results.push({
    id: 'closed',
    title: 'Manual push keeps a closed referral closed and skips the audit playbook',
    ok: closed.assignedUserId === 71 && closed.automationEnrollments.length === 0 &&
      closedReferral.status === 'Closed' && closedReferral.buyStatus === 'Closed',
    detail: `status=${closedReferral.status} automationCount=${closed.automationEnrollments.length}`,
  });

  await verifyEarlyHandoffs(page, results);
  await verifyOosImports(page, results);

  const unauthenticated = await browser.newContext();
  const unauthenticatedResponse = await unauthenticated.request.get(
    `${baseUrl}/api/referrals/${referrals.mobile.id}/fub-send`,
    { headers: { Origin: baseUrl, 'Sec-Fetch-Site': 'same-origin' } },
  );
  results.push({
    id: 'authorization',
    title: 'Unauthorized fixture request is rejected',
    ok: unauthenticatedResponse.status() === 401,
    detail: `status=${unauthenticatedResponse.status()}`,
  });
  await unauthenticated.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  await authenticateAdmin(mobilePage, adminId);
  await mobilePage.goto(`${baseUrl}/referrals/${referrals.unassigned.id}`);
  await communicationCard(mobilePage).getByRole('button', { name: 'Push to FUB' }).click();
  const dialog = await earlyPushDialog(mobilePage);
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.screenshot({ path: '/tmp/early-fub-390.png' });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  results.push({
    id: 'unassigned-mobile',
    title: 'Mobile unassigned referral prompts for an explicit choice and Cancel sends nothing',
    ok: await MockFubSendAttempt.countDocuments({ fixtureRunId, referralId: referrals.unassigned.id }) === 0,
    detail: 'Three choices fit at 390px and no agent was preselected',
  });
  const mobilePerson = await pushFromCard(mobilePage, referrals.mobile.id);
  const mobileCard = communicationCard(mobilePage);
  const actionBoxes = await Promise.all([
    mobileCard.getByRole('link', { name: 'Open in FUB' }).boundingBox(),
    mobileCard.getByRole('button', { name: 'Sent to FUB' }).boundingBox(),
  ]);
  await mobileCard.screenshot({ path: '/tmp/manual-fub-390.png' });
  results.push({
    id: 'manual-mobile',
    title: 'Active Lead push from the card fits on mobile and uses AHA despite OOS intake',
    ok: mobilePerson.assignedUserId === 71 && mobilePerson.automationEnrollments.length === 1 &&
      (await Referral.findById(referrals.mobile.id).orFail()).status === 'Active Lead' &&
      actionBoxes.every(box => box && box.x >= 0 && box.x + box.width <= 390),
    detail: `assignee=${mobilePerson.assignedUserId} automationCount=${mobilePerson.automationEnrollments.length}`,
  });
  await mobilePage.goto(`${baseUrl}/referrals/${referrals.mobilePairing.id}`);
  await moveToPaired(mobilePage);
  await mobilePage.getByRole('heading', { name: 'Confirm Paired → FUB' }).waitFor();
  await mobilePage.screenshot({
    path: '/tmp/paired-fub-390.png',
    fullPage: true,
  });
  const mobileBox = await mobilePage
    .getByRole('heading', { name: 'Confirm Paired → FUB' })
    .boundingBox();
  const mobileButtons = await Promise.all(
    [
      mobilePage.getByRole('button', { name: 'Pair and send to FUB' }),
      mobilePage.getByRole('button', { name: 'Pair without sending' }),
    ].map((button) => button.boundingBox()),
  );
  const mobileFits = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await mobilePage.getByRole('button', { name: 'Pair and send to FUB' }).click();
  await mobilePage.getByText('Paired saved and sent to Follow Up Boss.').waitFor();
  results.push({
    id: 'mobile-390',
    title: '390px real application flow',
    ok:
      mobileFits &&
      Boolean(mobileBox && mobileBox.x >= 0 && mobileBox.x + mobileBox.width <= 390) &&
      mobileButtons.every(
        (box) => box !== null && box.x >= 0 && box.x + box.width <= 390,
      ),
    detail: mobileBox ? `x=${mobileBox.x} width=${mobileBox.width}` : 'missing confirmation',
  });

  await mobile.close();
  await desktop.close();
  return results;
}

function renderResults(results: readonly ScenarioResult[], referrals: Record<string, FixtureReferral>): void {
  const rows = results
    .map(
      (result) =>
        `<tr><td>${result.title}</td><td>${result.ok ? 'pass' : 'fail'}</td><td>${result.detail}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paired FUB fixture</title></head><body><main><h1>Paired → FUB fixture</h1><p><a href="${baseUrl}/referrals/${referrals.weston.id}">Open the real fixture referral</a></p><table><thead><tr><th>Scenario</th><th>Result</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table></main></body></html>`;
  writeFileSync('/tmp/paired-fub-preview.html', html, 'utf8');
}

async function main(): Promise<void> {
  if (!configuredMongoUri || !databaseName.includes('fixture')) {
    throw new Error('The fixture worker requires an explicit isolated memory Mongo URI.');
  }
  const mongoUri = configuredMongoUri;
  const parsedMongo = new URL(mongoUri);
  Object.assign(process.env, {
    MONGODB_URI: mongoUri,
    AGENT_AUTO_ASSIGN_FIXTURE_MODE: 'true',
    ALLOW_AGENT_AUTO_ASSIGN: 'true',
    FUB_MOCK_FIXTURE_MODE: 'true',
    FUB_FIXTURE_RUN_ID: fixtureRunId,
    FIXTURE_MONGODB_HOST: parsedMongo.hostname,
    FIXTURE_MONGODB_PORT: parsedMongo.port,
    FIXTURE_MONGODB_DATABASE: databaseName,
    NEXTAUTH_URL: baseUrl,
    NEXTAUTH_SECRET: 'paired-fub-fixture-secret',
    AUTH_SECRET: 'paired-fub-fixture-secret',
    REFERRIO_FUB_ACCOUNT_ID: VERIFIED_FUB_ACCOUNT_ID,
    REFERRIO_INTEGRATION_SECRET: '',
    REFERRIO_INTELLIGENCE_URL: '',
    RESEND_API_KEY: '',
    OPENAI_API_KEY: '',
  });
  delete process.env.VERCEL_ENV;

  await connectMongo();
  const { adminId, referrals } = await seedFixture();
  process.env.FUB_MOCK_SCENARIOS = JSON.stringify({
    [referrals.partial.id]: {
      operation: 'populate_fields',
      mode: 'definitive_once',
    },
    [referrals.timeout.id]: {
      operation: 'assign_agent',
      mode: 'ambiguous_after_once',
    },
  });

  const nextProcess = spawn(
    'pnpm',
    ['exec', 'next', 'dev', '--port', String(port)],
    {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'development' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const appLogs: string[] = [];
  nextProcess.stdout?.on('data', (chunk) => appLogs.push(String(chunk)));
  nextProcess.stderr?.on('data', (chunk) => appLogs.push(String(chunk)));

  let browser: Browser | null = null;
  try {
    await waitForApp(nextProcess);
    browser = await chromium.launch();
    const results = await runBrowserFlow(browser, adminId, referrals);
    renderResults(results, referrals);
    const failed = results.filter((result) => !result.ok);
    console.log(
      JSON.stringify(
        {
          fixturePreviewUrl: `${baseUrl}/referrals/${referrals.weston.id}`,
          resultPreviewFile: '/tmp/paired-fub-preview.html',
          databaseHost: parsedMongo.hostname,
          databaseName,
          passed: failed.length === 0,
          results,
        },
        null,
        2,
      ),
    );
    if (failed.length > 0) {
      process.exitCode = 1;
    }
    if (process.env.FIXTURE_SERVE === 'true' && failed.length === 0) {
      console.log(`Fixture remains available at ${baseUrl}/referrals/${referrals.weston.id}`);
      await new Promise<void>((resolve) => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
      });
    }
  } catch (error) {
    console.error(error);
    console.error(appLogs.join('').slice(-8000));
    process.exitCode = 1;
  } finally {
    await browser?.close();
    nextProcess.kill('SIGTERM');
    await mongoose.disconnect();
  }
}

void main();
