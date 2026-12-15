// Run an actual Next.js server against disposable MongoDB and a local mail sink.
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { User } from '../src/models/user';
import { Agent } from '../src/models/agent';
import { LenderMC } from '../src/models/lender';
import { Referral } from '../src/models/referral';
import { Payment } from '../src/models/payment';
import { NPSToken } from '../src/models/nps-token';
import { generateNPSToken, updateNPSScore } from '../src/lib/server/nps';
import { labPassword, labUsernames } from './survey-lab-accounts';
import { prepareLocalRecognizer, seedRoutingLab } from './routing-lab';

const routing = process.argv.includes('--routing');
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000);

async function seed() {
  const passwordHash = await bcrypt.hash(labPassword, 10);
  const [admin, agentLogin, oosLogin, mcLogin] = await User.create([
    {
      username: labUsernames.admin,
      name: 'Demo Admin',
      email: 'admin@example.com',
      role: 'admin',
      passwordHash,
    },
    {
      username: labUsernames['aha-agent'],
      name: 'Sarah Johnson',
      email: 'sarah@example.com',
      role: 'agent',
      passwordHash,
    },
    {
      username: labUsernames['oos-agent'],
      name: 'Max Bell',
      email: 'max@example.com',
      role: 'agent',
      passwordHash,
    },
    {
      username: labUsernames.mc,
      name: 'Chris Lee',
      email: 'chris@example.com',
      role: 'mortgage-consultant',
      passwordHash,
    },
  ]);
  const [sarah, max, jordan] = await Agent.create([
    {
      name: 'Sarah Johnson',
      email: 'sarah@example.com',
      phone: '303-555-0101',
      ahaDesignation: 'AHA',
      userId: agentLogin._id,
    },
    {
      name: 'Max Bell',
      email: 'max@example.com',
      phone: '303-555-0102',
      ahaDesignation: 'AHA_OOS',
      userId: oosLogin._id,
    },
    {
      name: 'Jordan Shaw',
      email: 'jordan@example.com',
      phone: '303-555-0103',
      ahaDesignation: 'AGIT',
    },
  ]);
  const [chris, anne] = await LenderMC.create([
    {
      name: 'Chris Lee',
      email: 'chris@example.com',
      phone: '303-555-0104',
      userId: mcLogin._id,
    },
    { name: 'Anne Kim', email: 'anne@example.com', phone: '303-555-0105' },
  ]);

  if (routing) return seedRoutingLab(admin._id, sarah._id, chris._id);
  let sequence = 0;
  async function fixture(
    name: string,
    description: string,
    options: {
      type?:
        | 'outsideLender'
        | 'outsideAgent'
        | 'outsideBoth'
        | 'sale'
        | 'intro'
        | 'active'
        | 'lost'
        | 'terminated'
        | 'both';
      agent?: typeof sarah;
      listingAgent?: typeof sarah;
      mc?: typeof chris;
      age?: number;
    } = {},
  ) {
    const { type, agent = sarah, listingAgent = max, mc = chris, age = 1 } = options;
    const outsideAgent = type === 'outsideAgent' || type === 'outsideBoth';
    const i = ++sequence;
    const [firstName, lastName] = name.split(' ');
    const borrower = {
      name,
      firstName,
      lastName,
      email: firstName.toLowerCase() + i + '@example.com',
      phone: '720-555-' + String(100 + i).padStart(4, '0'),
    };
    const status =
      type === 'active'
        ? 'Under Contract'
        : type === 'lost'
          ? 'Lost'
          : type === 'terminated'
            ? 'Terminated'
            : 'Closed';
    const referral = await Referral.create({
      borrower,
      origin: type === 'intro' ? 'agent' : 'admin',
      loanFileNumber: String(81000000000 + i),
      lookingInZip: '80202',
      clientType:
        type === 'sale' ? 'Seller' : type === 'both' ? 'Both' : 'Buyer',
      assignedAgent: agent._id,
      buySideAgent: type === 'sale' ? null : agent._id,
      sellSideAgent:
        type === 'both' ? listingAgent._id : type === 'sale' ? agent._id : null,
      dealSide: type === 'sale' ? 'sell' : 'buy',
      lender: mc._id,
      status,
      buyStatus: type === 'sale' ? 'New Lead' : status,
      sellStatus: type === 'sale' || type === 'both' ? 'Closed' : 'New Lead',
      referralDate: daysAgo(age + 40),
      createdAt: daysAgo(age + 40),
      statusLastUpdated: daysAgo(age),
    });
    const deal = (sale: boolean) =>
      Payment.create({
        referralId: referral._id,
        agentId: type === 'both' && sale ? listingAgent._id : agent._id,
        side: sale ? 'sell' : 'buy',
        status:
          type === 'active'
            ? 'under_contract'
            : type === 'terminated'
              ? 'terminated'
              : 'closed',
        propertyAddress: 100 + i + (sale ? ' Lake Ave' : ' Park St'),
        propertyCity: 'Denver',
        propertyState: 'CO',
        propertyPostalCode: '80202',
        closingDate: daysAgo(type === 'active' ? 0 : age),
        underContractDate: daysAgo(age + 28),
        expectedAmountCents: 270000,
        contractPriceCents: 45000000,
        commissionBasisPoints: 300,
        referralFeeBasisPoints: 2000,
        usedAfc: !sale && type !== 'outsideLender' && type !== 'outsideBoth',
        usedAssignedAgent: !outsideAgent,
        agentAttribution: outsideAgent ? 'OUTSIDE_AGENT' : 'AHA',
        terminatedAt: type === 'terminated' ? daysAgo(age) : null,
        terminatedReason: type === 'terminated' ? 'financing' : null,
      });
    const payment = type === 'lost' ? null : await deal(type === 'sale');
    if (type === 'both') await deal(true);
    if (description)
      await mongoose.connection
        .collection('survey_examples')
        .insertOne({ name, description, id: referral._id, i });
    return { referral, payment, borrower, agent, mc };
  }

  await fixture('Taylor Reed', 'Closed · All three surveys');
  await fixture('Sam Davis', 'Under contract · Try closing a deal', {
    type: 'active',
  });
  await fixture('Ari Blake', 'Lost · No deal created', { type: 'lost' });
  await fixture('Carmen Miles', 'Terminated · Financing', {
    type: 'terminated',
  });
  await fixture('Kit Moore', 'Outside lender · Agent rating and lender feedback', {
    type: 'outsideLender',
  });
  await fixture('Fran Allen', 'Outside agent · MC rating and agent feedback', {
    type: 'outsideAgent',
  });
  await fixture('Riley Chen', 'Outside agent and lender · Client feedback only', { type: 'outsideBoth' });
  await fixture('Pat Ellis', 'Purchase and sale · Two different agents', { type: 'both' });
  await fixture('Drew Allen', 'Purchase and sale · One agent for both', { type: 'both', listingAgent: sarah });
  await fixture('Robin Day', 'Agent introduction · No surveys · Try Reassign MC', {
    type: 'intro',
    agent: max,
    mc: anne,
  });
  await fixture('Morgan Lane', 'AGIT · Excluded', { agent: jordan });
  await fixture('Leslie West', '', { type: 'intro', agent: max, mc: anne });
  await fixture('Alex Rivers', 'Closed · Additional test case');
  const stories = [
    [
      'Kerry Lin',
      3,
      'Quick weekend responses. The introduction was delayed.',
      'Sarah kept us informed.',
      'We had to upload the same paperwork twice.',
    ],
    [
      'Avery Cole',
      9,
      'Chris explained every step clearly.',
      'Great teamwork.',
      'I waited for the introduction. The closing was smooth.',
    ],
    [
      'Lou Park',
      17,
      'I loved the quick updates.',
      'The agent was responsive.',
      'We had to send our documents twice.',
    ],
    [
      'Kelly Smith',
      40,
      'Fast answers on weekends.',
      'Excellent communication.',
      'The process was smooth.',
    ],
    [
      'Kai Cruz',
      105,
      'Great communication.',
      'Excellent teamwork.',
      'Easy paperwork.',
    ],
    [
      'Jane Taylor',
      6,
      'Closing was delayed.',
      'Helpful agent.',
      'The portal was confusing.',
    ],
    [
      'Devon Gray',
      15,
      'I was missing updates.',
      'The team was responsive.',
      'No one explained the next step.',
    ],
    [
      'Mia Hart', 11,
      'Chris was responsive and clear throughout.',
      'Max was great with communication.',
      'Fast updates and a smooth closing.',
    ],
    [
      'Jo Hall',
      4,
      'The handoff was delayed.',
      'Great responsiveness.',
      'I had to submit the documents twice.',
    ],
  ] as const;
  for (const [index, [name, age, a, b, c]] of stories.entries()) {
    const { referral, payment, borrower, agent, mc } = await fixture(name, '', {
      age,
      agent: index >= 5 ? max : sarah,
      mc: index >= 5 && name !== 'Mia Hart' ? anne : chris,
      type: name === 'Jo Hall' ? 'terminated' : undefined,
    });
    const respondents = [agent, mc, borrower];
    await NPSToken.insertMany(
      ['agent', 'mc', 'client'].map((role, r) => ({
        token: generateNPSToken(),
        type: 'survey',
        recipientRole: role,
        outcome: name === 'Jo Hall' ? 'unsuccessful' : 'closed',
        recipientEmail: respondents[r].email,
        recipientName: respondents[r].name,
        agentId: agent._id,
        agentName: agent.name,
        mcId: mc._id,
        mcName: mc.name,
        paymentId: payment!._id,
        referralId: referral._id,
        inviteKey: [referral._id, payment!._id, role].join(':'),
        includeAgent: role !== 'agent',
        includeMc: role !== 'mc',
        agentScore: role !== 'agent' ? (index === 5 ? 8 : 10) : undefined,
        mcScore:
          role !== 'mc' ? (index === 6 ? 6 : index === 1 ? 9 : 10) : undefined,
        willingness: r < 2 ? (index === 6 ? 'maybe' : 'yes') : undefined,
        submitted: true,
        submittedAt: daysAgo(age - 1),
        sentBy: admin._id,
        sentAt: daysAgo(age),
        sendCount: 1,
        expiresAt: daysAgo(age - 30),
        feedback: [a, b, c][r],
      })),
    );
  }
  for (const agent of [sarah, max])
    await updateNPSScore('agent', String(agent._id));
  for (const mc of [chris, anne])
    await updateNPSScore('lender', String(mc._id));
}

async function main() {
  const port = Number(process.env.SURVEY_LAB_PORT ?? (routing ? 4327 : 4317));
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Invalid local port');
  const origin = 'http://127.0.0.1:' + port;
  const server = routing
    ? await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } })
    : await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  try {
    const uri =
      server.getUri('survey-fixture-' + randomBytes(6).toString('hex')).split('?')[0] +
      '?tls=false';
    await mongoose.connect(uri);
    await seed();
    await mongoose.disconnect();
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      NODE_ENV: 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      SURVEY_SANDBOX: '1',
      ROUTING_LAB: routing ? '1' : '',
      ROUTING_LAB_OCR: routing ? prepareLocalRecognizer() : '',
      NEXTAUTH_SECRET: randomBytes(32).toString('hex'),
      NEXTAUTH_URL: origin,
      APP_URL: origin,
      MONGODB_URI: uri,
      OPENAI_API_KEY: '',
      RESEND_API_KEY: '',
      EMAIL_FROM: '',
      EMAIL_SERVER: '',
      FUB_API_KEY: '',
      FOLLOW_UP_BOSS_API_KEY: '',
    };
    // Next loads local env files independently. Never load real integration credentials into this lab.
    if (
      ['.env', '.env.local', '.env.development', '.env.development.local'].some(
        (f) => existsSync(f),
      )
    ) {
      throw new Error(
        'Use a clean worktree without Next.js environment files to run this lab.',
      );
    }
    const child = spawn(
      process.execPath,
      [
        join('node_modules', 'next', 'dist', 'bin', 'next'),
        'dev',
        '-H',
        '127.0.0.1',
        '-p',
        String(port),
      ],
      { env, stdio: 'inherit' },
    );
    console.log(
      routing ? 'Routing lab' : 'Survey lab',
      origin + '/login?callbackUrl=' + (routing ? '/routing-lab' : '/survey-lab'),
      '· ' + labUsernames.admin + ' / ' + labPassword,
    );
    process.once('SIGINT', () => child.kill('SIGINT'));
    process.once('SIGTERM', () => child.kill('SIGTERM'));
    await new Promise<void>((resolve, reject) => {
      child.once('exit', (code) =>
        code ? reject(new Error('Next.js stopped with ' + code)) : resolve(),
      );
      child.once('error', reject);
    });
  } finally {
    await mongoose.disconnect();
    await server.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
