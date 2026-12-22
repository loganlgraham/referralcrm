/** @jest-environment node */
import { NextRequest } from 'next/server';
import sharp from 'sharp';

import { POST } from '@/app/api/agents/[id]/routing-profile/analyze/route';
import { getCurrentSession } from '@/lib/auth';
import { routingFactKey, type RoutingFact } from '@/lib/routing-preview/types';
import { maxImageBytes } from '@/lib/server/routing-extraction';
import { analyzeLabScreenshot, labTransactions } from '@/lib/server/routing-lab-screenshot';
import { readRoutingMcs } from '@/lib/server/routing-mcs';
import { existingDealKeys, readRoutingProfile } from '@/lib/server/routing-profiles';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';
import { Agent } from '@/models/agent';
import { User } from '@/models/user';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/user', () => ({ User: { collection: { findOne: jest.fn() } } }));
jest.mock('@/models/agent', () => ({ Agent: { findOne: jest.fn(), find: jest.fn() } }));
jest.mock('@/lib/server/routing-profiles', () => ({ existingDealKeys: jest.fn(), readRoutingProfile: jest.fn() }));
jest.mock('@/lib/server/routing-lab-screenshot', () => ({
  ...jest.requireActual('@/lib/server/routing-lab-screenshot'), analyzeLabScreenshot: jest.fn(),
}));
jest.mock('@/lib/server/routing-mcs', () => ({
  ...jest.requireActual('@/lib/server/routing-mcs'), readRoutingMcs: jest.fn(),
}));
jest.mock('@/lib/server/survey-sandbox', () => ({ isSurveySandbox: jest.fn() }));

const userId = '6afe0df9ac60a148a3db2651';
const id = '6afe0df9ac60a148a3db2652';
const url = `https://example.test/api/agents/${id}/routing-profile/analyze`;
const text = [
  'Up to 2hrs one way from 80014 for serious leads of at least $350k (will take lower price points but not super far away)',
  'I am comfortable working with buyers all over the metro area and north to Greeley, northeast to Brush, and up to the front range. I have some experience with septic tanks and wells. I have limited comfort with land and working with sellers in rural areas and/or custom properties.',
].join('\n\n');
const screenshot = async () => {
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'white' } }).png().toBuffer();
  return { source: 'screenshot', image: 'data:image/png;base64,' + png.toString('base64') };
};

function analyze(input: unknown, site = 'same-origin') {
  const request = new NextRequest(url, {
    method: 'POST', headers: { 'sec-fetch-site': site, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  return POST(request, { params: { id } });
}

function mockModel(result: unknown) {
  const network = jest.spyOn(global, 'fetch').mockImplementation(async () => Response.json({
    choices: [{ message: { content: JSON.stringify(result) } }],
  }));
  jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development', OPENAI_API_KEY: 'mock-key', SURVEY_SANDBOX: '' });
  return network;
}

beforeEach(() => {
  jest.resetAllMocks();
  (getCurrentSession as jest.Mock).mockResolvedValue({ user: { id: userId, role: 'admin' } });
  (User.collection.findOne as jest.Mock).mockResolvedValue({ role: 'admin' });
  (Agent.findOne as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => ({ name: 'Leah Wells' }) }) });
  (Agent.find as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => [] }) });
  (readRoutingProfile as jest.Mock).mockResolvedValue({ bio: text, version: 1, facts: [] });
  (readRoutingMcs as jest.Mock).mockResolvedValue([]);
  (existingDealKeys as jest.Mock).mockImplementation(async () => new Set());
});
afterEach(() => jest.restoreAllMocks());

it.each(['agent', 'mortgage-consultant', 'manager'])('protects agent analysis from %s users', async role => {
  (getCurrentSession as jest.Mock).mockResolvedValue({ user: { role, id: userId } });
  expect((await analyze({ source: 'bio' })).status).toBe(403);
  expect(readRoutingProfile).not.toHaveBeenCalled();
});

it('denies cross-site requests, stale admin sessions, and non-AHA profiles', async () => {
  expect((await analyze({ source: 'bio' }, 'same-site')).status).toBe(403);
  (User.collection.findOne as jest.Mock).mockResolvedValueOnce({ role: 'agent' });
  expect((await analyze({ source: 'bio' })).status).toBe(403);
  (Agent.findOne as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => null }) });
  expect((await analyze({ source: 'bio' })).status).toBe(404);
  expect(Agent.findOne).toHaveBeenCalledWith({ _id: id, ahaDesignation: 'AHA' });
  expect(readRoutingProfile).not.toHaveBeenCalled();
});

it('reads a bio only from the selected profile and preserves travel conditions and seller-specific cautions locally', async () => {
  const response = await analyze({ source: 'bio' });
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  const result = await response.json();
  expect(result.warnings[0]).toMatch(/unavailable/);
  expect(result.facts).toEqual([
    { source: 'bio', kind: 'travel', side: 'both', detail: text.split('\n')[0] },
    { source: 'bio', kind: 'strength', side: 'buy', detail: expect.stringMatching(/Greeley.*Brush.*front range/) },
    { source: 'bio', kind: 'strength', side: 'both', detail: expect.stringContaining('some experience with septic tanks and wells') },
    { source: 'bio', kind: 'caution', side: 'both', detail: 'I have limited comfort with land' },
    { source: 'bio', kind: 'caution', side: 'sell', detail: expect.stringMatching(/sellers.*rural.*custom/) },
  ]);
  expect((await analyze({ source: 'bio', text: 'forged' })).status).toBe(422);
  (readRoutingProfile as jest.Mock).mockResolvedValue({ bio: '', facts: [] });
  expect((await analyze({ source: 'bio' })).status).toBe(422);
});

it('redacts contacts before model review, rejects invented details, and limits output to draft facts', async () => {
  const network = mockModel({ facts: [
    { kind: 'strength', side: 'buy', detail: 'FHA buyers in Denver' },
    { kind: 'strength', side: 'both', detail: 'Can travel anywhere' },
  ] });
  const result = await (await analyze({
    source: 'admin', text: 'FHA buyers in Denver. Contact me at 555-123-1234, example@example.com, 123 Bernard St.',
  })).json();
  expect(result.facts).toEqual([{ source: 'admin', kind: 'strength', side: 'buy', detail: 'FHA buyers in Denver' }]);
  expect(result.warnings).toHaveLength(1);
  expect(network.mock.calls[0][1]?.body).not.toMatch(/555-123|example@example|Bernard|Leah Wells/);
  expect(JSON.parse(String(network.mock.calls[0][1]?.body))).toMatchObject({ store: false, response_format: { type: 'json_schema' } });
});

it.each(['admin', 'bio'])('checks the side of each %s claim independently of the model’s previous answer', async source => {
  const prose = 'I help buyers in Denver with VA loans. I travel up to 45 minutes. I avoid rural listings.';
  (readRoutingProfile as jest.Mock).mockResolvedValue({ bio: prose, facts: [] });
  const network = mockModel({ facts: [
    { kind: 'strength', side: 'sell', detail: 'I help buyers in Denver with VA loans' },
    { kind: 'travel', side: 'buy', detail: 'I travel up to 45 minutes' },
    { kind: 'caution', side: 'buy', detail: 'I avoid rural listings' },
  ] });
  const response = await analyze(source === 'admin' ? { source, text: prose } : { source });
  expect(network).toHaveBeenCalledTimes(1);
  expect(await response.json()).toEqual({
    facts: [
      { source, kind: 'strength', side: 'buy', detail: 'I help buyers in Denver with VA loans' },
      { source, kind: 'travel', side: 'both', detail: 'I travel up to 45 minutes' },
      { source, kind: 'caution', side: 'sell', detail: 'I avoid rural listings' },
    ],
    warnings: [],
  });
});

it('preserves travel limits scoped by the surrounding sentence and qualifications mentioning both roles', async () => {
  const facts = [
    { kind: 'travel', side: 'sell', detail: 'I can travel 30 minutes' },
    { kind: 'travel', side: 'buy', detail: 'I drive 45 miles for them' },
    { kind: 'strength', side: 'buy', detail: 'I help buyers evaluate new listings' },
  ];
  mockModel({ facts });
  const result = await (await analyze({
    source: 'admin',
    text: 'For sellers, I can travel 30 minutes. I work with buyers. I drive 45 miles for them. I help buyers evaluate new listings.',
  })).json();
  expect(result.facts).toEqual(facts.map(fact => ({ ...fact, source: 'admin' })));
});

it('falls back to local proposals when the provider fails, with a warning', async () => {
  mockModel(null).mockRejectedValue(new Error('provider details'));
  const result = await (await analyze({ source: 'admin', text: 'I help sellers in Parker. I avoid land. I can drive 2 hours one way.' })).json();
  expect(result.facts.map((fact: RoutingFact) => fact.kind)).toEqual(['strength', 'caution', 'travel']);
  expect(result.warnings[0]).toMatch(/unavailable/);
  expect(JSON.stringify(result)).not.toContain('provider details');
});

it('keeps the nearby exception with travel, separates restrictions from strengths and omits lender preference', async () => {
  const result = await (await analyze({
    source: 'admin',
    text: 'I drive up to 90 minutes for $400k+;\nI accept lower prices nearby. I work with buyers and sellers in Parker but avoid land. I prefer AFC buyers.',
  })).json();
  expect(result.facts).toEqual([
    { source: 'admin', kind: 'travel', side: 'both', detail: 'I drive up to 90 minutes for $400k+; I accept lower prices nearby.' },
    { source: 'admin', kind: 'strength', side: 'both', detail: 'I work with buyers and sellers in Parker' },
    { source: 'admin', kind: 'caution', side: 'both', detail: 'avoid land.' },
  ]);
});

it('recognizes service areas and ZIP-only text while leaving out home, excluded, and budget references', async () => {
  const result = await (await analyze({
    source: 'admin', text: 'Greeley and Brush\nDenver, CO 80205\n80014\nNo Parker\nI live in Lakewood\nBudget $80205',
  })).json();
  expect(result.facts).toEqual(['Greeley', 'Brush', 'Denver, CO 80205', '80014'].map(detail =>
    ({ source: 'admin', kind: 'coverage', side: 'both', detail })));
});

it('rejects malformed and oversized inputs before sending anything', async () => {
  const network = mockModel(null);
  for (const input of [
    { source: 'admin', text: 'x'.repeat(10001) },
    { source: 'screenshot', image: 'https://example.test/photo.png' },
    { source: 'screenshot', image: 'data:image/png;base64,ZmFrZQ==' },
    { source: 'screenshot', image: 'data:image/webp;base64,' + Buffer.alloc(maxImageBytes + 1).toString('base64') },
    { source: 'screenshot', image: (await screenshot()).image.replace('image/png', 'image/jpeg') },
  ]) expect((await analyze(input)).status).toBe(422);
  expect(network).not.toHaveBeenCalled();
});

const sale = {
  side: 'buy', city: 'Aurora', state: 'CO', zip: '80014', price: 455000, date: '2026-07-16', loan: 'FHA',
} as const;
const screenshotRow = { ...sale, buyerAgent: 'Wells, Leah', listAgent: null, address: null, loanOfficer: null, propertyType: null };
const screenshotFact = { source: 'screenshot', kind: 'deal', ...sale } as const;

it('lets an admin review Alex Elliot sales on Alexa Elliot’s profile without losing MC matches or storing either agent name', async () => {
  (Agent.findOne as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => ({ name: 'Alexa Elliot' }) }) });
  const mcId = '6afe0df9ac60a148a3db2653';
  (readRoutingMcs as jest.Mock).mockResolvedValue([{ id: mcId, name: 'Jamie Example' }]);
  const row = { ...screenshotRow, buyerAgent: 'Alex Elliot', loanOfficer: 'Jamie Example', address: '555 Example St' };
  mockModel({ rows: [row, { ...row, address: '333 Other Ave' }] });
  const response = await analyze(await screenshot());
  expect(response.status).toBe(200);
  const result = await response.json();
  const expected = [row.address, '333 Other Ave'].map(address => ({
    ...screenshotFact, address, loanOfficer: row.loanOfficer, mcId,
  }));
  expect(result.facts).toEqual(expected);
  expect(result.suggestedProfile).toBeUndefined();
  expect(result.warnings.join(' ')).toContain('Alexa Elliot');
  for (const fact of expected) expect(result.agentWarnings[routingFactKey(fact)]).toContain('Alex Elliot');
  expect(JSON.stringify(result.facts)).not.toMatch(/Elliot|agentWarnings|base64/);
});

it('warns only on mismatched screenshot rows after excluding repeats, existing deals and invalid dates', async () => {
  const row = screenshotRow;
  const otherBuyer = { ...row, price: 420000, buyerAgent: 'Someone Else', listAgent: 'Leah Wells' };
  mockModel({ rows: [
    row, otherBuyer, otherBuyer, { ...otherBuyer, price: 380000 }, { ...otherBuyer, price: 410000 },
    { ...row, side: 'sell', listAgent: 'Another Agent' },
    { ...otherBuyer, date: '2026-02-30' },
    { ...row, side: 'sell', buyerAgent: null, listAgent: 'LEAH WELLS', zip: null, loan: null },
  ] });
  const fact = screenshotFact;
  (readRoutingProfile as jest.Mock).mockResolvedValue({ bio: '', facts: [{ ...fact, price: 380000 }] });
  (existingDealKeys as jest.Mock).mockResolvedValue(new Set([routingFactKey({ ...fact, price: 410000 })]));
  const result = await (await analyze(await screenshot())).json();
  const buy = { ...fact, price: otherBuyer.price };
  const sell = { ...fact, side: 'sell' } as const;
  expect(result.facts).toEqual([fact, buy, sell, { ...sell, zip: '', loan: '' }]);
  expect(result.agentWarnings).toEqual({
    [routingFactKey(buy)]: expect.stringContaining('Someone Else'),
    [routingFactKey(sell)]: expect.stringContaining('Another Agent'),
  });
  expect(result.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/1.*unclear/), expect.stringMatching(/3.*duplicate/)]));
  expect(result.suggestedProfile).toBeUndefined();
  expect(JSON.stringify(result.facts)).not.toMatch(/Leah|Someone Else|Another Agent|base64/);
});

it('keeps partial and missing names reviewable without borrowing the opposite agent name', async () => {
  mockModel({ rows: [
    { ...screenshotRow, buyerAgent: 'Alex', listAgent: 'Opposite Agent' },
    { ...screenshotRow, side: 'sell', buyerAgent: 'Opposite Agent', listAgent: null },
  ] });
  const result = await (await analyze(await screenshot())).json();
  const sell = { ...screenshotFact, side: 'sell' } as const;
  expect(result.facts).toEqual([screenshotFact, sell]);
  expect(result.agentWarnings[routingFactKey(screenshotFact)]).toContain('Alex');
  expect(result.agentWarnings[routingFactKey(sell)]).toMatch(/couldn['’]t read/i);
  expect(JSON.stringify(result)).not.toContain('Opposite Agent');
  expect(result.suggestedProfile).toBeUndefined();
});

it('returns a deal for side correction even if no other screenshot rows are ready', async () => {
  mockModel({ rows: [{ ...screenshotRow, side: null, listAgent: 'Different Agent' }] });
  const result = await (await analyze(await screenshot())).json();
  expect(result.facts).toEqual([]);
  expect(result.pendingDeals).toEqual([{ ...screenshotFact, side: null }]);
  expect(result.warnings.join(' ')).toContain('Leah Wells');
  expect(result.suggestedProfile).toBeUndefined();
});

it('keeps rows available whether the other buyer agent matches one AHA profile or several', async () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...screenshotRow, buyerAgent: 'Johnson, Sarah', listAgent: 'Leah Wells', address: `${123 + i} Example St`,
  }));
  mockModel({ rows });
  const match = { _id: '6afe0df9ac60a148a3db2654', name: 'Sarah Johnson' };
  const roster = [match];
  (Agent.find as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => roster }) });
  const result = await (await analyze(await screenshot())).json();
  expect(Agent.find).toHaveBeenCalledWith({ ahaDesignation: 'AHA', active: { $ne: false } });
  expect(result.facts).toEqual(rows.map(({ address }) => ({ ...screenshotFact, address })));
  expect(Object.keys(result.agentWarnings)).toHaveLength(rows.length);
  expect(result.suggestedProfile).toEqual({ id: match._id, name: match.name });
  expect(result.warnings.join(' ')).toContain('Leah Wells');
  roster.push({ ...match, _id: '6afe0df9ac60a148a3db2655' });
  const ambiguous = await (await analyze(await screenshot())).json();
  expect(ambiguous.suggestedProfile).toBeUndefined();
  expect(ambiguous.facts).toEqual(result.facts);
  expect(Object.keys(ambiguous.agentWarnings)).toHaveLength(rows.length);
});

it('still returns the screenshot for review if the optional roster lookup fails', async () => {
  mockModel({ rows: [{ ...screenshotRow, buyerAgent: 'Another Agent' }] });
  (Agent.find as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => { throw new Error('roster unavailable'); } }) });
  const result = await (await analyze(await screenshot())).json();
  expect(result.facts).toEqual([screenshotFact]);
  expect(result.agentWarnings[routingFactKey(screenshotFact)]).toContain('Another Agent');
  expect(result.suggestedProfile).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain('roster unavailable');
});

it('distinguishes prior approvals from an unreadable agent column', async () => {
  const text = 'Side\tBuyer Agent\tDate\tCity\tSold Price\nBuying\tLeah Wells\t2026-01-07\tLakewood\t$540k';
  const input = { source: 'admin', text };
  const first = await (await analyze(input)).json();
  expect(first.facts).toHaveLength(1);
  (readRoutingProfile as jest.Mock).mockResolvedValue({ bio: '', facts: first.facts });
  const duplicate = await (await analyze(input)).json();
  expect(duplicate.warnings[0]).toContain('already approved');
  const unreadable = await (await analyze({ ...input, text: text.replace('Leah Wells', '') })).json();
  expect(unreadable.warnings[0]).toContain('agent name or side');
  expect(unreadable.suggestedProfile).toBeUndefined();
  expect(Agent.find).not.toHaveBeenCalled();
});

it('reads pasted spreadsheet rows locally and withholds wrong-side, duplicate and incomplete records', async () => {
  const network = mockModel(null);
  const rows = [
    ['Address', 'Date', 'Side', 'Loan Officer', 'Lending Company', 'Buyer Agent', 'List Agent', 'Sold Price', 'Type'],
    ['555 Example Ave, Aurora CO 80014', 'Nov 19, 2026', 'Buying', 'Sensitive', 'Private', 'Leah Wells', 'Other Agent', '$455.5K', 'FHA'],
    ['555 Example Ave, Aurora CO 80014', '11/19/2026', 'Buying', 'Sensitive', 'Private', 'Leah Wells', 'Other Agent', '$455,500', 'FHA'],
    ['Arvada CO 80002', '2026-08-15', 'Listing', '', '', 'Leah Wells', 'Other Agent', '$360,000', 'FHA'],
    ['Aurora CO 80014', '2026-08-10', 'Listing', '', '', 'Other Agent', 'Leah Wells', '$1.2M', 'Conventional'],
    ['Aurora CO 80014', '02/30/2026', 'Buying', '', '', 'Leah Wells', '', '$440k', 'FHA'],
  ];
  const result = await (await analyze({ source: 'admin', text: rows.map(row => row.join('\t')).join('\n') })).json();
  expect(result.facts).toEqual([
    { source: 'admin', kind: 'deal', side: 'buy', city: 'Aurora', zip: '80014', address: '555 Example Ave, Aurora CO 80014', state: 'CO', loan: 'FHA', date: '2026-11-19', price: 455500 },
    { source: 'admin', kind: 'deal', side: 'sell', city: 'Aurora', zip: '80014', state: 'CO', loan: 'Conventional', date: '2026-08-10', price: 1200000 },
  ]);
  expect(result.warnings).toHaveLength(3);
  expect(JSON.stringify(result)).not.toMatch(/Other Agent|Leah|Sensitive|Private/);
  const incomplete = await analyze({ source: 'admin', text: 'address\tname\n555 Example Ave\tUnknown Person' });
  expect(await incomplete.json()).toEqual({ facts: [], warnings: [expect.stringMatching(/header row/)] });
  expect(network).not.toHaveBeenCalled();
});

it('keeps titled spreadsheets, incomplete tabbed rows and tabbed city lists local', async () => {
  const network = mockModel(null);
  const table = 'Recent transactions\nSide\tBuyer Agent\tDate\tAddress\tSold Price\nBuying\tLeah Wells\t2026-09-08\tAurora CO 80014\t$350k';
  expect((await (await analyze({ source: 'admin', text: table })).json()).facts)
    .toMatchObject([{ kind: 'deal', side: 'buy', zip: '80014', price: 350000 }]);
  const malformed = 'Recent transactions\nIncomplete\tPrivate Name';
  expect((await (await analyze({ source: 'admin', text: malformed })).json()).facts).toEqual([]);
  const bullets = '### Colorado\n*\tDenver\n*\tAurora\nI have experience with rural homes.';
  expect((await (await analyze({ source: 'admin', text: bullets })).json()).facts)
    .toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'coverage', detail: 'Aurora' })]));
  expect(network).not.toHaveBeenCalled();
});

it('leaves screenshot rows empty when there is no model or its response fails', async () => {
  const input = await screenshot();
  expect(await (await analyze(input)).json()).toEqual({ facts: [], warnings: [expect.stringMatching(/not configured/)] });
  mockModel({ facts: [{ detail: 'bad output' }] });
  expect(await (await analyze(input)).json()).toEqual({ facts: [], warnings: [expect.stringMatching(/Could not read/)] });
  expect(analyzeLabScreenshot).not.toHaveBeenCalled();
});

it('uses the correct spreadsheet columns for loan officer, financing and property type', async () => {
  const text = [
    ['Side', 'Buyer Agent', 'Date', 'Street', 'Unit', 'City', 'State', 'ZIP', 'Loan Officer', 'Lending Company', 'Loan Type', 'Property Type', 'Price', 'Client'],
    ['Buying', 'Leah Wells', '07/23/2026', '555 Example Blvd', '2B', 'Aurora', 'Colorado', '80014-2345', 'Jamie Example', 'Some Bank', 'VA', 'Townhouse', '$400k', 'Private Client'],
    ['Buying', 'Leah Wells', '07/24/2026', '555 Other St', '', 'Aurora', 'CO', '80014', 'J Example', 'Some Bank', 'FHA', 'N/A', '$450k', 'Private Client'],
  ].map(row => row.join('\t')).join('\n');
  const result = await (await analyze({ source: 'admin', text })).json();
  const common = { kind: 'deal', source: 'admin', side: 'buy', city: 'Aurora', state: 'CO', zip: '80014' };
  expect(result.facts).toEqual([
    { ...common, date: '2026-07-23', address: '555 Example Blvd Unit 2B', loan: 'VA', propertyType: 'Townhouse', price: 400000, loanOfficer: 'Jamie Example' },
    { ...common, date: '2026-07-24', address: '555 Other St', loan: 'FHA', price: 450000 },
  ]);
  expect(JSON.stringify(result)).not.toMatch(/Private Client|Some Bank|Leah Wells/);
});

it('keeps displayed property details and full officer names, never inventing a condo or linking a missing name', async () => {
  const address = '555 Example St Apt 402 Lakewood, CO 80214-1234';
  const row = {
    address, city: null, state: 'co', zip: '80214-1234', side: 'buy', buyerAgent: 'Leah Wells', listAgent: null,
    date: 'Jan 7, 2026', price: 455000, loan: 'FHA', loanOfficer: 'Jamie Example', propertyType: null,
  };
  const mcId = '6afe0df9ac60a148a3db2653';
  (readRoutingMcs as jest.Mock).mockResolvedValue([{ id: mcId, name: 'Jamie Example' }]);
  mockModel({ rows: [
    row,
    { ...row, date: 'Nov. 19, 2026', propertyType: 'Townhome', loanOfficer: 'N/A' },
    { ...row, zip: '80014' },
    { ...row, date: 'Feb 30, 2026' },
  ] });
  const result = await (await analyze(await screenshot())).json();
  const deal = {
    kind: 'deal', source: 'screenshot', address, city: 'Lakewood', state: 'CO', zip: '80214',
    side: 'buy', price: 455000, loan: 'FHA',
  };
  expect(result.facts).toEqual([
    { ...deal, date: '2026-01-07', propertyType: 'Apartment', loanOfficer: 'Jamie Example', mcId },
    { ...deal, date: '2026-11-19', propertyType: 'Townhome' },
  ]);
  expect(result.warnings).toContainEqual(expect.stringMatching(/2 rows.*unclear/));
});

it('checks ZIPs and states in screenshot columns and addresses without replacing the stated city', async () => {
  const row = {
    address: '555 Example Blvd, Lakewood, CO 80214-1234', city: 'Lakewood', state: 'Colorado', zip: null,
    side: 'buy', buyerAgent: 'Leah Wells', listAgent: null, date: '2026-01-07', price: 455000,
    loan: null, loanOfficer: null, propertyType: null,
  };
  mockModel({ rows: [
    row,
    { ...row, address: null, zip: '00000' },
    { ...row, address: '555 Example Blvd, Lakewood, CO 00000' },
    { ...row, address: '555 Example Blvd, Lakewood, CA 80214', state: null },
    { ...row, address: null, zip: '80214', state: 'CA' },
    { ...row, address: null, state: 'XX' },
    { ...row, address: '555 Example Blvd, Boston MA 02108', city: 'Boston', state: 'MA' },
  ] });
  const result = await (await analyze(await screenshot())).json();
  expect(result.facts).toMatchObject([
    { city: 'Lakewood', state: 'CO', zip: '80214' },
    { city: 'Boston', state: 'MA', zip: '02108' },
  ]);
  expect(result.warnings).toContainEqual(expect.stringMatching(/5 rows.*unclear/));
});

it('reads a local Vision table by header and row, flagging a different agent only on the stated side', () => {
  const lines = [
    ['ADDRESS', 'DATE', 'SIDE', 'LOAN OFFICER', 'LENDING COMPANY', 'BUYER AGENT', 'LIST AGENT', 'SOLD PRICE', 'TYPE'],
    ['555 Example St Unit 4D Lakewood, CO 80214-1234', 'Jan 7, 2026', 'Buying', 'Taylor J. Example', 'Private Lender', 'Leah Wells', 'Other Agent', '$540k', 'Conventional'],
    ['888 New Ave, Aurora CO 80014', '2026-06-22', 'Selling', 'N/A', 'Private Lender', 'Other Agent', 'Leah Wells', '$400k', 'FHA'],
    ['888 New Ave, Aurora CO 80014', '2026-07-22', 'Buying', 'Another Officer', 'Private Lender', 'Other Agent', 'Leah Wells', '$400k', 'FHA'],
  ].flatMap((row, i) => row.map((text, j) => ({ text, x: j / 10, y: (i + 1) / 10 })));
  const { facts, agentWarnings } = labTransactions(lines, 'Leah Wells');
  expect(facts).toStrictEqual([
    {
      source: 'screenshot', kind: 'deal', side: 'buy', date: '2026-01-07', city: 'Lakewood', state: 'CO', zip: '80214',
      address: '555 Example St Unit 4D Lakewood, CO 80214-1234', propertyType: 'Unit',
      loanOfficer: 'Taylor J. Example', loan: 'Conventional', price: 540000,
    },
    {
      source: 'screenshot', kind: 'deal', side: 'sell', date: '2026-06-22', city: 'Aurora', state: 'CO', zip: '80014',
      address: '888 New Ave, Aurora CO 80014', loan: 'FHA', price: 400000,
    },
    {
      source: 'screenshot', kind: 'deal', side: 'buy', date: '2026-07-22', city: 'Aurora', state: 'CO', zip: '80014',
      address: '888 New Ave, Aurora CO 80014', loan: 'FHA', price: 400000, loanOfficer: 'Another Officer',
    },
  ]);
  expect(agentWarnings).toEqual({ [routingFactKey(facts[2])]: expect.stringContaining('Other Agent') });
});

it('sends the original PNG to local OCR only in the verified test lab', async () => {
  const network = mockModel(null);
  jest.replaceProperty(process, 'env', { ...process.env, OPENAI_API_KEY: '', SURVEY_SANDBOX: '1' });
  (isSurveySandbox as jest.Mock).mockReturnValue(true);
  (analyzeLabScreenshot as jest.Mock).mockResolvedValue({ facts: [], warnings: ['lab'] });
  const input = await screenshot();
  expect((await (await analyze(input)).json()).warnings).toEqual(['lab']);
  expect(analyzeLabScreenshot).toHaveBeenCalledWith(Buffer.from(input.image.split(',')[1], 'base64'), 'Leah Wells');
  expect(network).not.toHaveBeenCalled();
});

it('keeps the preview local even if an external credential is configured', async () => {
  const network = mockModel(null);
  jest.replaceProperty(process, 'env', { ...process.env, SURVEY_SANDBOX: '1' });
  (isSurveySandbox as jest.Mock).mockReturnValue(true);
  const draft = await (await analyze({ source: 'bio' })).json();
  expect(draft.warnings[0]).toMatch(/locally/);
  expect(draft.facts).toHaveLength(5);
  expect(network).not.toHaveBeenCalled();
});
