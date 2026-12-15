/** @jest-environment node */
import mongoose, { Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';

import { GET as kpiScore } from '@/app/api/agents/[id]/kpi-score/route';
import { GET as adminRead, PATCH } from '@/app/api/agents/[id]/routing-profile/route';
import { GET as dashboard } from '@/app/api/dashboard/route';
import { GET as myBio, PUT } from '@/app/api/me/routing-bio/route';
import { getCurrentSession, type Session } from '@/lib/auth';
import { closingWindow } from '@/lib/routing-preview/geography';
import { matchProfile } from '@/lib/routing-preview/match';
import { referralNeeds } from '@/lib/routing-preview/needs';
import { routingFactKey, type RoutingFact } from '@/lib/routing-preview/types';
import { computeAgentMetrics } from '@/lib/server/agent-metrics';
import { buildAgentRecommendations } from '@/lib/server/agent-recommendations';
import { buildDashboardReport, DASHBOARD_REPORT_METRICS } from '@/lib/server/dashboard-report';
import { recordedClosings } from '@/lib/server/routing-closings';
import { splitCoverageList } from '@/lib/server/routing-list';
import { existingDealKeys, readRoutingProfiles } from '@/lib/server/routing-profiles';
import { Agent } from '@/models/agent';
import { AgentRoutingProfile } from '@/models/agent-routing-profile';
import { LenderMC } from '@/models/lender';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';
import { Zip } from '@/models/zip';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));

let mongo: MongoMemoryReplSet;
const agent = new Types.ObjectId();
const user = new Types.ObjectId();
const admin = new Types.ObjectId();
const unlinked = new Types.ObjectId();
const id = String(agent);
const context = { params: { id } };
const note: RoutingFact = { source: 'admin', kind: 'caution', side: 'sell', detail: 'Check before rural listings.' };
const bioFact: RoutingFact = { source: 'bio', kind: 'strength', side: 'buy', detail: 'Experienced with wells.' };
const deal: RoutingFact = {
  source: 'screenshot', kind: 'deal', side: 'buy', date: '2026-01-07', zip: '80014',
  city: 'Aurora', price: 440000, loan: 'FHA',
};

function signIn(role: Session['user']['role'], userId = role === 'admin' ? admin : user) {
  jest.mocked(getCurrentSession).mockResolvedValue({
    user: { id: String(userId), role, org: 'AHA', email: 'same@example.test' }, expires: '',
  });
}

function request(method = 'GET', body?: unknown, site = 'same-origin') {
  return new NextRequest('https://preview.example.test/api', {
    method, headers: { 'sec-fetch-site': site, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const patch = (version: number, facts: unknown[]) => PATCH(request('PATCH', { version, facts }), context);
const put = (bio: string) => PUT(request('PUT', { bio }));

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Agent.init(), AgentRoutingProfile.init(), Payment.init(), Referral.init(), Zip.init()]);
}, 60000);

beforeEach(async () => {
  await Promise.all([Agent, AgentRoutingProfile, LenderMC, Payment, Referral, User, Zip].map(model => model.collection.deleteMany({})));
  await Promise.all([
    Agent.collection.insertOne({
      _id: agent, userId: user, name: 'Test Agent', email: 'same@example.test', ahaDesignation: 'AHA', active: true,
    }),
    User.collection.insertMany([user, admin, unlinked].map(_id => ({
      _id, role: _id === admin ? 'admin' : 'agent', username: String(_id), email: `${_id}@example.test`,
    }))),
  ]);
  signIn('admin');
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('rejects anonymous, cross-site, stale and disabled accounts and keeps error responses private', async () => {
  const read = () => adminRead(request(), context);
  jest.mocked(getCurrentSession).mockResolvedValue(null);
  expect((await read()).status).toBe(401);
  signIn('admin');
  expect((await adminRead(request('GET', undefined, 'cross-site'), context)).status).toBe(403);
  signIn('admin', user);
  expect((await patch(0, [note])).status).toBe(403);
  signIn('admin');
  await User.collection.updateOne({ _id: admin }, { $set: { disabled: true } });
  const disabled = await read();
  expect(disabled.status).toBe(403);
  expect(disabled.headers.get('cache-control')).toBe('private, no-store');
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
});

it.each(['agent', 'manager', 'viewer', 'mc'] as const)('denies %s direct staff access', async role => {
  signIn(role);
  expect((await adminRead(request(), context)).status).toBe(403);
  expect((await patch(0, [note])).status).toBe(403);
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
});

it('limits admin review to local AHA and never allows admins to edit the agent bio', async () => {
  expect((await put('Unauthorized')).status).toBe(403);
  expect((await myBio(request())).status).toBe(403);
  await Agent.collection.updateOne({ _id: agent }, { $set: { ahaDesignation: 'AHA_OOS' } });
  expect((await adminRead(request(), context)).status).toBe(404);
  expect((await patch(0, [note])).status).toBe(404);
  expect((await adminRead(request(), { params: { id: 'invalid' } })).status).toBe(404);
});

it('only accepts the linked user ID, ignores email matches and hides all review details from agents', async () => {
  expect((await patch(0, [note])).status).toBe(200);
  signIn('agent', unlinked);
  expect((await myBio(request())).status).toBe(404);
  expect((await put('Not mine')).status).toBe(404);
  signIn('agent');
  expect((await PUT(request('PUT', { agentId: id, bio: 'spoof' }))).status).toBe(422);
  expect((await PUT(request('PUT', { bio: '', facts: [] }))).status).toBe(422);
  expect((await put('x'.repeat(4001))).status).toBe(422);
  expect(await (await myBio(request())).json()).toEqual({ bio: '' });
  const saved = await put('  Test bio  ');
  expect(saved.headers.get('cache-control')).toBe('private, no-store');
  expect(await saved.json()).toEqual({ bio: 'Test bio' });
  expect(await (await myBio(request())).json()).toEqual({ bio: 'Test bio' });
  expect((await readRoutingProfiles([id])).profiles).toEqual(new Map([[id, [note]]]));
});

it('retains independent approvals and invalidates stale admin edits when a bio changes or is cleared', async () => {
  const empty = await adminRead(request(), context);
  expect(empty.headers.get('cache-control')).toBe('private, no-store');
  expect(await empty.json()).toMatchObject({ version: 0, facts: [], bio: '' });
  signIn('agent');
  expect((await put('I work with wells.')).status).toBe(200);
  signIn('admin');
  expect((await readRoutingProfiles([id])).profiles.get(id)).toEqual([]);
  expect(await (await adminRead(request(), context)).json()).toMatchObject({
    version: 1, bio: 'I work with wells.', facts: [],
  });
  expect(await (await patch(1, [note, bioFact])).json()).toMatchObject({
    version: 2, bio: 'I work with wells.', facts: [note, bioFact],
  });
  const reviewed = await AgentRoutingProfile.findById(agent).lean();
  expect(reviewed?.facts[0]).toEqual({ data: note, reviewedAt: expect.any(Date), reviewedBy: admin, reviewedVersion: 2 });
  signIn('agent');
  await put('I work with wells.');
  expect((await readRoutingProfiles([id])).profiles.get(id)).toEqual([note, bioFact]);
  await put('I prefer city homes.');
  signIn('admin');
  expect((await patch(2, [note, bioFact])).status).toBe(409);
  expect(await (await adminRead(request(), context)).json()).toMatchObject({
    version: 3, bio: 'I prefer city homes.', facts: [note],
  });
  expect((await patch(3, [note, { ...bioFact, detail: 'City homes' }])).status).toBe(200);
  signIn('agent');
  expect((await put('')).status).toBe(200);
  const cleared = await AgentRoutingProfile.findById(agent).lean();
  expect(cleared?.facts).toEqual([reviewed?.facts[0]]);
  expect(cleared?.bio).toBe('');
  expect(cleared?.version).toBe(5);
});

it('prevents competing reviews from overwriting one another even on the initial insert', async () => {
  for (const version of [0, 1]) {
    const pair = await Promise.all([patch(version, [note]), patch(version, [deal])]);
    expect(pair.map(row => row.status).sort()).toEqual([200, 409]);
    const saved = await (await adminRead(request(), context)).json();
    expect(saved).toEqual(await pair.find(row => row.status === 200)?.json());
    const coverage = await Agent.findById(agent).select('zipCoverage').lean<{ zipCoverage?: string[] }>();
    expect(coverage?.zipCoverage ?? []).toEqual(saved.facts[0].kind === 'deal' ? ['80014'] : []);
  }
});

it('merges reviewed ZIPs by city and removes only the imported coverage when correcting or undoing', async () => {
  const original = { label: 'Aurora, CO', zipCodes: ['80012'] };
  const manual = { label: 'South metro', zipCodes: ['80112'] };
  await Agent.collection.updateOne({ _id: agent }, { $set: {
    zipCoverage: ['80012', '80202'], coverageLocations: [original],
  } });
  await Zip.collection.insertOne({ code: '80014', city: 'Aurora', agents: [unlinked] });
  const other = { ...deal, city: 'AURORA', zip: '80013' };
  expect((await patch(0, [deal, { ...deal, price: 450000 }, other, { ...deal, zip: '80012' }])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({
    zipCoverage: ['80012', '80202', '80014', '80013'],
    coverageLocations: [
      { label: original.label, zipCodes: ['80012', '80014', '80013'] },
      { label: '80202', zipCodes: ['80202'] },
    ],
  });
  expect(await Zip.findOne({ code: '80014' }).lean()).toMatchObject({ agents: [unlinked, agent] });
  // An independent manual edit made after approval must survive both correction and undo.
  await Agent.updateOne({ _id: agent }, { $push: { coverageLocations: manual, zipCoverage: '80112' } });
  expect((await patch(1, [deal])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({
    zipCoverage: ['80012', '80202', '80112', '80014'],
  });
  expect((await patch(2, [])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({
    zipCoverage: ['80012', '80202', '80112'], coverageLocations: [original, manual],
  });
  expect(await Zip.findOne({ code: '80014' }).lean()).toMatchObject({ agents: [unlinked] });
  expect(await Zip.countDocuments({ agents: agent })).toBe(0);
});

it('saves approved cities sharing ZIPs alongside deals and keeps the deal ZIP when the list is removed', async () => {
  const { facts } = splitCoverageList('### Boulder and surrounding areas\n* Louisville\n* Superior\n### Denver metro area\n* Aurora', 'admin');
  expect(facts).toHaveLength(3);
  expect((await patch(0, [deal])).status).toBe(200);
  const saved = await patch(1, [deal, ...facts]);
  expect(saved.status).toBe(200);
  const { coverage } = await (await adminRead(request(), context)).json();
  expect(coverage).toEqual(expect.arrayContaining([
    { label: 'Louisville, CO', zipCodes: expect.arrayContaining(['80027']) },
    { label: 'Superior, CO', zipCodes: ['80027'] },
    { label: 'Aurora, CO', zipCodes: expect.arrayContaining(['80012', '80014']) },
  ]));
  expect(coverage).toHaveLength(3);
  expect(await Zip.countDocuments({ agents: agent, code: '80027' })).toBe(1);
  expect((await patch(2, [{ ...facts[0], detail: 'Orchard Valley' }])).status).toBe(422);
  expect((await patch(2, [deal])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({
    zipCoverage: ['80014'], coverageLocations: [{ label: 'Aurora, CO', zipCodes: ['80014'] }],
  });
  expect(await Zip.countDocuments({ agents: agent })).toBe(1);
});

it('preserves legacy ZIP-only coverage and an imported ZIP later added under a manual label', async () => {
  await Agent.collection.updateOne({ _id: agent }, { $set: { zipCoverage: ['80014', '80202'] } });
  const manual = { label: 'Family farm market', zipCodes: ['80013'] };
  expect((await patch(0, [deal, { ...deal, zip: '80013' }])).status).toBe(200);
  await Agent.updateOne({ _id: agent }, { $push: { coverageLocations: manual } });
  expect((await patch(1, [])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({
    zipCoverage: ['80014', '80202', '80013'], coverageLocations: [manual],
  });
  expect(await Zip.countDocuments({ agents: agent, code: '80013' })).toBe(1);
});

it('requires review before adding bio ZIPs and retires only those with no remaining support', async () => {
  signIn('agent');
  await put('I serve 80013 and 80014.');
  expect(await Agent.findById(agent).lean()).not.toHaveProperty('zipCoverage');
  signIn('admin');
  const bio = { ...bioFact, detail: 'I serve 80013 and 80014.' };
  expect((await patch(1, [bio, deal])).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({ zipCoverage: expect.arrayContaining(['80013', '80014']) });
  signIn('agent');
  expect((await put('')).status).toBe(200);
  expect(await Agent.findById(agent).lean()).toMatchObject({ zipCoverage: ['80014'] });
  expect((await readRoutingProfiles([id])).profiles.get(id)).toEqual([deal]);
});

it('keeps approved property and MC details private while sharing just the resulting coverage', async () => {
  const mc = new Types.ObjectId();
  const officer = { _id: mc, email: 'sample@example.test', name: 'Casey Example', active: true };
  await LenderMC.collection.insertOne(officer);
  const evidence = {
    ...deal, address: '123 Example St, Aurora, CO 80014', state: 'CO',
    loanOfficer: officer.name, propertyType: 'Condo',
  };
  const result = await (await patch(0, [evidence])).json();
  expect(result.facts).toEqual([{ ...evidence, mcId: String(mc) }]);
  expect(result.coverage).toEqual([{ label: 'Aurora, CO', zipCodes: ['80014'] }]);
  expect((await readRoutingProfiles([id])).profiles.get(id)).toEqual(result.facts);
  const shared = JSON.stringify(await Promise.all([Agent.findById(agent).lean(), Zip.find().lean()]));
  for (const field of [evidence.address, officer.name, String(mc), evidence.propertyType]) expect(shared).not.toContain(field);
  expect(await LenderMC.findById(mc).lean()).toEqual(officer);
  const unlinked = await (await patch(1, [{ ...evidence, mcId: null }])).json();
  expect(unlinked.facts[0].mcId).toBeNull();
  expect(unlinked.coverage).toEqual(result.coverage);
});

it('rechecks edited transaction ZIPs and states before writing any profile or coverage changes', async () => {
  for (const fields of [
    { zip: '00000' },
    { state: 'CA' },
    { zip: '', state: 'XX' },
    { zip: '', address: '123 Example St, Aurora, CO 00000-1234' },
    { zip: '', address: '123 Example St, Aurora, CA 80014' },
    { zip: '80014', address: '123 Example St, Aurora CA' },
    { zip: '', address: '123 Example St, Aurora, California 80014' },
    { zip: '', state: 'CA', address: '123 Example St, Aurora, CO 80014-1234' },
    { zip: '80014', address: '123 Example St, Aurora, CO 80013, USA' },
  ]) {
    const response = await patch(0, [note, { ...deal, ...fields }]);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/ZIP/);
  }
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
  expect(await Agent.findById(agent).lean()).not.toHaveProperty('zipCoverage');
  expect(await Zip.countDocuments()).toBe(0);
  const result = await patch(0, [
    { ...deal, city: 'Edgewater', zip: '', address: '123 Example St, Edgewater, CO 80214-1234' },
    { ...deal, city: 'Boston', state: 'MA', zip: '02108' },
    { ...deal, city: 'Superior', state: 'CO', zip: '80027', address: '123 Example Ct' },
    { ...deal, city: 'Brush', state: 'CO', zip: '', address: '123 Example St Unit 80016' },
  ]);
  expect(result.status).toBe(200);
  expect((await result.json()).coverage).toEqual([
    { label: 'Edgewater, CO', zipCodes: ['80214'] },
    { label: 'Boston, MA', zipCodes: ['02108'] },
    { label: 'Superior, CO', zipCodes: ['80027'] },
    { label: 'Brush, CO', zipCodes: ['80723'] },
  ]);
});

it('allows unrelated edits on legacy deals but rechecks an edited deal before saving', async () => {
  const legacy = { ...deal, state: 'CA' };
  await AgentRoutingProfile.collection.insertOne({
    _id: agent, version: 1, facts: [{ data: legacy, reviewedAt: new Date(), reviewedBy: admin, reviewedVersion: 1 }],
  });
  expect((await patch(1, [legacy, note])).status).toBe(200);
  expect((await patch(2, [{ ...legacy, price: 500000 }, note])).status).toBe(422);
  expect((await patch(2, [{ ...legacy, state: 'CO' }, note])).status).toBe(200);
});

it('rolls back profile and agent changes if the ZIP index update fails', async () => {
  jest.spyOn(Zip, 'bulkWrite').mockRejectedValueOnce(new Error('index unavailable'));
  expect((await patch(0, [deal])).status).toBe(500);
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
  expect(await Agent.findById(agent).lean()).not.toHaveProperty('zipCoverage');
  expect(await Zip.countDocuments()).toBe(0);
});

it('validates fields, rejects unsupported sources and duplicate rows without partial writes', async () => {
  const invalid = [
    [bioFact], [deal, { ...deal, source: 'admin' }], [note, { ...note, detail: note.detail.toUpperCase() }],
    [{ ...deal, reviewedBy: 'client' }], [{ ...deal, date: '2026-02-30' }], [{ ...deal, price: -10 }],
    [{ ...deal, source: 'bio' }], [{ ...note, side: 'other' }], [{ ...note, detail: '' }],
  ];
  for (const facts of invalid) expect((await patch(0, facts)).status).toBe(422);
  expect((await PATCH(request('PATCH', { version: 0, facts: [], bio: 'spoof' }), context)).status).toBe(422);
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
});

it('checks Referrio closings by credited agent, side, day and property, including date-only imports', async () => {
  const referralId = new Types.ObjectId();
  await Referral.collection.insertOne({ _id: referralId, buySideAgent: agent });
  await Payment.collection.insertOne({
    referralId, side: 'buy', status: 'payment_sent', closingDate: new Date(deal.date),
    propertyPostalCode: deal.zip, contractPriceCents: deal.price * 100,
  });
  expect((await patch(0, [note, deal])).status).toBe(422);
  expect(await AgentRoutingProfile.countDocuments()).toBe(0);
  await Payment.collection.updateOne({ referralId }, { $set: { closingDate: new Date('2026-01-08T02:00:00Z') } });
  expect(await existingDealKeys(id, [
    deal, { ...deal, side: 'sell' }, { ...deal, zip: '80015' }, { ...deal, price: 400000 },
  ])).toEqual(new Set([routingFactKey(deal)]));
  await Payment.collection.updateOne({ referralId }, { $set: { agentId: unlinked } });
  expect(await existingDealKeys(id, [deal])).toEqual(new Set());
  await Payment.collection.updateOne({ referralId }, { $set: { agentId: agent, usedAssignedAgent: false } });
  expect(await existingDealKeys(id, [deal])).toEqual(new Set());
});

it('reconciles later Referrio closings with earlier uploads on every preview without writing back', async () => {
  const now = new Date('2026-12-15T18:00:00Z');
  const needs = referralNeeds({ zips: ['80014'], price: null, side: 'buy', loanType: '', note: '' });
  await Agent.updateOne({ _id: agent }, { $set: { zipCoverage: ['80521'] } });
  const first = { ...deal, address: '123 South Example St Apt 1, Aurora, CO 80014' };
  const second = { ...first, address: '123 S Example St #2 Aurora CO 80014' };
  expect((await patch(0, [first, second])).status).toBe(200);
  const { profiles, manualZips } = await readRoutingProfiles([id]);
  expect(manualZips.get(id)).toEqual(['80521']);
  const score = async (current?: string) => {
    const history = await recordedClosings([id], closingWindow(now), current);
    return matchProfile(profiles.get(id)!, needs, now, history.get(id), manualZips.get(id));
  };
  expect((await score()).geography?.points).toBe(12);
  const referralId = new Types.ObjectId();
  const thirdReferral = new Types.ObjectId();
  await Referral.collection.insertMany([
    { _id: referralId, borrower: { email: 'one@example.test' }, buySideAgent: agent, assignedAgent: unlinked, clientType: 'Buyer' },
    { _id: thirdReferral, borrower: { email: 'two@example.test' }, buySideAgent: unlinked, assignedAgent: unlinked, clientType: 'Buyer' },
  ]);
  // This first native deal was added after the screenshot. The UTC timestamp
  // is early on January 8 but the transaction closed January 7 in Denver.
  await Payment.collection.insertOne({
    referralId, side: 'buy', status: 'payment_sent', closingDate: new Date('2026-01-08T02:00:00Z'),
    propertyPostalCode: '80014-0001', propertyAddress: '123 S Example Street Unit 1',
    contractPriceCents: 43985000,
  });
  expect(await score()).toMatchObject({
    bonus: 12, geography: { points: 12, reason: '2 buyer closings in 80014', sources: expect.stringContaining('1 duplicate excluded') },
  });
  expect((await score(String(referralId))).geography?.reason).toBe('1 buyer closing in 80014');
  const distinct = { ...first, address: '123 S Example St #3 Aurora CO 80014' };
  expect(await existingDealKeys(id, [first, second, distinct])).toEqual(new Set([routingFactKey(first)]));
  await Payment.collection.insertOne({
    referralId: thirdReferral, agentId: agent, side: 'buy', status: 'paid', closingDate: new Date(deal.date),
    propertyAddress: distinct.address, contractPriceCents: deal.price * 100,
  });
  expect(await score()).toMatchObject({
    bonus: 15, geography: {
      points: 15,
      reason: '3 buyer closings in 80014',
      sources: '2 from Referrio · 1 from screenshots · 1 duplicate excluded · Latest Jan 2026',
    },
  });
  expect(await Payment.countDocuments()).toBe(2);
  expect(await (await adminRead(request(), context)).json()).toMatchObject({ version: 1, facts: [first, second] });
  await Payment.collection.updateOne({ referralId: thirdReferral }, { $set: { status: 'terminated' } });
  expect((await score()).geography?.points).toBe(12);
});

it('counts credited same-side properties, excluding incomplete, outside, deleted, future and unrelated deals', async () => {
  const now = new Date('2026-12-15T18:00:00Z');
  const referralId = new Types.ObjectId();
  const deleted = new Types.ObjectId();
  await Referral.collection.insertMany([
    { _id: referralId, borrower: { email: 'active@example.test' }, assignedAgent: agent, clientType: 'Buyer', lookingInZip: '80014' },
    { _id: deleted, borrower: { email: 'deleted@example.test' }, assignedAgent: agent, deletedAt: now },
  ]);
  const row = { referralId, closingDate: new Date('2026-02-10'), side: 'buy', status: 'closed', propertyPostalCode: '80014' };
  await Payment.collection.insertMany([
    row, { ...row, propertyPostalCode: null }, { ...row, agentAttribution: 'OUTSIDE_AGENT' },
    { ...row, agentId: unlinked }, { ...row, usedAssignedAgent: false }, { ...row, status: 'under_contract' },
    { ...row, status: 'terminated' }, { ...row, referralId: deleted }, { ...row, referralId: new Types.ObjectId() },
    { ...row, closingDate: new Date('2024-12-14') }, { ...row, closingDate: new Date('2026-12-16') },
    { ...row, closingDate: null }, { ...row, side: 'sell' },
  ]);
  const history = await recordedClosings([id], closingWindow(now));
  expect(history.get(id)?.filter(sale => sale.zip && sale.side === 'buy')).toHaveLength(1);
  const needs = referralNeeds({ zips: ['80014'], price: null, side: 'buy', loanType: '', note: '' });
  expect(matchProfile([], needs, now, history.get(id)).geography?.reason).toBe('1 buyer closing in 80014');
});

it('preserves native records, KPIs, ranks, reports, automatic eligibility and workload through edits and undo', async () => {
  const now = new Date('2026-12-15T18:00:00Z');
  jest.useFakeTimers({
    now,
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval',
      'clearInterval', 'performance', 'hrtime', 'queueMicrotask'],
  });
  // Exercise the real report renderer and dashboard route without making a network request.
  jest.spyOn(global, 'fetch').mockImplementation(url => dashboard(new NextRequest(String(url))));
  const referral = { _id: new Types.ObjectId(), org: 'AHA', ahaBucket: 'AHA' };
  const referrals = ['Closed', 'Active Lead', 'Paired'].map((status, index) => ({
    _id: new Types.ObjectId(), assignedAgent: agent, status, createdAt: now, updatedAt: now, origin: 'admin',
    borrower: { name: 'Example Client', email: `buyer-${index}@example.test` }, org: 'AHA', clientType: 'Buyer',
  }));
  await Referral.collection.insertMany(referrals);
  await Payment.collection.insertOne({
    referralId: referrals[0]._id, agentId: agent, side: 'buy', status: 'paid', closingDate: now, paidDate: now,
    usedAssignedAgent: true, receivedAmountCents: 250000, contractPriceCents: 43000000, updatedAt: now, createdAt: now,
  });
  const snapshot = async () => {
    const [record, leads, payments, metrics, automatic, report, score, totals] = await Promise.all([
      Agent.findById(agent).select('-coverageLocations -zipCoverage').lean(),
      Referral.find().lean(), Payment.find().lean(), computeAgentMetrics([agent]),
      buildAgentRecommendations({ referral, autoAssignAha: true, now, mcOverride: null, zipOverride: null, fubPermitted: false }),
      buildDashboardReport({
        reportName: 'Routing isolation', reportTimeframe: 'This month', network: 'AHA',
        metrics: DASHBOARD_REPORT_METRICS.map(metric => metric.id),
        origin: 'https://preview.example.test', auth: { kind: 'cookie', cookie: '' },
      }),
      kpiScore(request(), context).then(response => response.json()),
      dashboard(new NextRequest('https://preview.example.test/api/dashboard?timeframe=month')).then(response => response.json()),
    ]);
    return { record, leads, payments, metrics, automatic, report, score, summary: totals.main.summary, ranks: totals.agent.ahaLeaderboards };
  };
  const before = await snapshot();
  expect(before.score).toMatchObject({ rank: 1, qualified: true, referralCount: 3 });
  expect(before.summary).toMatchObject({ totalReferrals: 3, dealsClosedInTimeframe: 1 });
  expect(before.report.html).toContain('Routing isolation');
  expect(before.report.csv).toContain('Revenue summary');
  expect(before.automatic.provisional).toBe(true);
  signIn('agent');
  expect((await put('Comfortable with wells.')).status).toBe(200);
  signIn('admin');
  expect(await snapshot()).toEqual(before);
  const facts = Array.from({ length: 10 }, (_, index) => ({ ...deal, price: deal.price + index * 1000 }));
  const edits = [
    { version: 1, facts, status: 200 },
    { version: 2, facts: [deal, deal], status: 422 },
    { version: 2, facts: [note, { ...deal, price: 450000 }], status: 200 },
    { version: 3, facts: [], status: 200 },
  ];
  for (const change of edits) {
    expect((await patch(change.version, change.facts)).status).toBe(change.status);
    expect(await snapshot()).toEqual(before);
  }
  expect((await readRoutingProfiles([id])).profiles.get(id)).toEqual([]);
});
