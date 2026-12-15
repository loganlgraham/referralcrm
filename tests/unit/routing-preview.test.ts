/** @jest-environment node */
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { POST } from '@/app/api/referrals/[id]/routing-preview/route';
import { GET } from '@/app/api/referrals/[id]/agent-recommendations/route';
import { getCurrentSession, type Session } from '@/lib/auth';
import type { AgentRecommendation } from '@/lib/recommendations/agent-policy';
import { compareRouting, matchProfile } from '@/lib/routing-preview/match';
import { importedMcNote, referralNeeds, topicsIn } from '@/lib/routing-preview/needs';
import { routingFactKey, type RoutingFact } from '@/lib/routing-preview/types';
import { buildAgentRecommendations } from '@/lib/server/agent-recommendations';
import { readAhaAgentMappings } from '@/lib/server/mock-fub-send';
import { recordedClosings } from '@/lib/server/routing-closings';
import { labTransactions } from '@/lib/server/routing-lab-screenshot';
import { readRoutingProfiles } from '@/lib/server/routing-profiles';
import { InboundReferralMessage } from '@/models/inbound-referral-message';
import { Referral } from '@/models/referral';
import { User } from '@/models/user';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/intelligence-viewer', () => ({
  authorizeFubViewer: jest.fn(async () => ({ role: 'admin', access: { ok: true } })),
}));
jest.mock('@/lib/server/agent-recommendations', () => ({ buildAgentRecommendations: jest.fn() }));
jest.mock('@/lib/server/mock-fub-send', () => ({ readAhaAgentMappings: jest.fn() }));
jest.mock('@/lib/server/routing-closings', () => ({ recordedClosings: jest.fn() }));
jest.mock('@/lib/server/routing-profiles', () => ({ readRoutingProfiles: jest.fn() }));

const now = new Date('2026-12-15T12:00:00Z');
const note = { authorName: 'Inbound Email Import', authorRole: 'system', content: 'Saved note' };
const needs = (text: string) => referralNeeds({ side: 'buy', price: 450000, zips: ['80013'], loanType: 'FHA', note: text });
const fact: RoutingFact = { source: 'admin', kind: 'strength', detail: 'Septic systems and private wells', side: 'buy' };
const profiles = new Map<string, RoutingFact[]>([
  ['a', [{ ...fact, detail: 'Condos', source: 'bio' }]], ['b', [fact]],
]);
// Model the current automatic ranking independently of the preview weights.
function agent(agentId: string, overall: number, mc = overall, contract = overall, workload = overall): AgentRecommendation {
  const outcomeScore = (20 * overall + 30 * mc + 15 * contract) / 80;
  const score = Math.round((outcomeScore + 15 * workload / 80) * 10) / 10;
  const rate = (points: number, trials = 20) => ({
    points, trials, successes: Math.round(trials * points / 100), baseline: 0.5,
    adjusted: points / 100, applicable: trials > 0,
  });
  return {
    agentId, name: 'Agent ' + agentId, rank: agentId === 'a' ? 1 : 2, score, baseScore: score, outcomeScore,
    adequateHistory: true, evidenceStrength: 'Strong', coverage: 'not_listed',
    factors: {
      overall: rate(overall), mc: rate(mc, 10), contract: rate(contract), zip: rate(50, 0), usedAfc: rate(50, 0),
      workload: {
        points: workload, active: 3, underContract: 1, weightedActive: 7, poolMedian: 7, known: true,
        stageCounts: { 'New Lead': 1, Paired: 1, 'In Communication': 0, 'Active Lead': 1 },
      },
    },
    excludedOutcomes: 0, unknownLossReasons: 0, afcUnknown: 0, missingOutcomes: 0,
    outcomeCompleteness: 1, fub: { state: 'neutral', reason: 'paused' }, reasons: [],
  };
}
const ranked = [agent('a', 52), agent('b', 50)];
const mappings = ranked.map(({ agentId }, i) => ({ agentId, fubUserId: i + 1, auditedFubUserId: i + 1 }));
const sales = [1, 2, 3].map(day => ({
  date: '2026-03-0' + day, city: 'Aurora', zip: '80013', price: 450000,
  side: 'buy' as const, currentReferral: false,
}));
const strengths: RoutingFact[] = [fact, { ...fact, source: 'bio', detail: 'First-time buyers and septic systems' }];
const fullNeeds = needs('First-time buyer looking for septic systems and private wells.');

it('keeps later notes, hidden imports, missing information and co-borrower blocks out', () => {
  const other = { ...note, authorRole: 'agent', content: 'VA loan' };
  expect(importedMcNote([other])).toBe('');
  expect(importedMcNote([{ ...note, hiddenFromAgent: true }, other], 'Original')).toBe('');
  expect(importedMcNote([{ ...note, hiddenFromMc: true }])).toBe('');
  expect(importedMcNote([other, {
    ...note, content: 'Intake received with missing information: phone.\n\nNeeds septic.\n\nCobwrFirst: Private\nCobwrLast: Contact',
  }])).toBe('Needs septic.');
  expect(importedMcNote([note], 'First-time buyer 303-555-0111 a@example.com')).toBe('First-time buyer [phone] [email]');
});

it('matches only supported needs, ignoring lender names, people, negative requests and conflicting financing', () => {
  expect(topicsIn('Moving from VA. Call Leah Wells at Wells Fargo.')).toEqual(['Relocation']);
  expect(topicsIn('No condos, interested in rural homes. No septic or well water.')).toEqual(['Rural property']);
  expect(topicsIn('A ranch-style home. Route this buyer to me.')).toEqual([]);
  expect(topicsIn('Septic tanks and wells, first-time homebuyer with a VA loan.')).toEqual(['First-time buyer', 'Septic', 'Well water', 'VA']);
  expect(needs('Interested in VA financing and a condo').noteTopics).toEqual(['Condo']);
  expect(needs('Looking in Highlands Ranch.')).toMatchObject({ noteCities: ['Highlands Ranch'], noteTopics: [] });
});

it('lets notes alone change the pick while preserving eligibility, linking and caution rules', () => {
  const input = { ranked, mappings, profiles, now, needs: needs('Septic and wells') };
  expect(compareRouting(input)).toMatchObject({
    originalId: 'a', suggestedId: 'b',
    candidates: [
      { id: 'a', score: 52, baseScore: 39, bonus: 0, previewScore: 39 },
      { id: 'b', score: 50, baseScore: 37.5, geography: undefined, noteMatch: { points: 8 }, previewScore: 45.5 },
    ],
  });
  expect(compareRouting({ ...input, needs: needs('') }).suggestedId).toBe('a');
  expect(compareRouting({ ...input, profiles: new Map([['b', [fact]]]) }).suggestedId).toBe('b');
  expect(compareRouting({ ...input, ranked: [agent('a', 62), ranked[1]] }).suggestedId).toBe('a');
  expect(compareRouting({ ...input, mappings: [mappings[0]] }).candidates).toHaveLength(1);
  expect(compareRouting({ ...input, mappings: [] }).suggestedId).toBeNull();
  expect(compareRouting({ ...input, ranked: [ranked[0], { ...ranked[1], adequateHistory: false }] }).suggestedId).toBe('a');
  expect(compareRouting({ ...input, profiles: new Map([...profiles, ['b', [fact, { ...fact, kind: 'caution', detail: 'No septic' }]]]) }).suggestedId).toBe('a');
});

it('can change the pick on performance alone, keeping the current scores and order visible', () => {
  // The second agent closes more overall but has weaker results with this MC.
  const result = compareRouting({
    ranked: [agent('a', 40, 80, 60, 40), agent('b', 80, 40, 60, 40)],
    mappings, profiles: new Map(), now, needs: needs(''),
  });
  expect(result).toMatchObject({
    originalId: 'a', suggestedId: 'b',
    candidates: [
      { id: 'a', score: 58.8, baseScore: 39, bonus: 0, previewScore: 39,
        breakdown: { overall: 12, mc: 12, contract: 9, workload: 6 } },
      { id: 'b', score: 53.8, baseScore: 45, bonus: 0, previewScore: 45,
        breakdown: { overall: 24, mc: 6, contract: 9, workload: 6 } },
    ],
  });
});

it('rounds only after adding all four weighted performance contributions', () => {
  const result = compareRouting({
    ranked: [agent('a', 51, 51, 51, 50)], mappings, profiles: new Map(), now, needs: needs(''),
  });
  // 15.3 + 7.65 + 7.65 + 7.5 = 38.1. Rounding each component first would yield 38.2.
  expect(result.candidates[0]).toMatchObject({ baseScore: 38.1, previewScore: 38.1 });
});

it('spans zero to 100 points with all 15 geographic and 10 note points available separately', () => {
  const result = compareRouting({
    ranked: [agent('a', 100), agent('b', 0)], mappings, now, needs: fullNeeds,
    closings: new Map([['a', sales]]), profiles: new Map([['a', strengths]]),
  });
  expect(result.candidates).toMatchObject([
    {
      score: 100, baseScore: 75, breakdown: { overall: 30, mc: 15, contract: 15, workload: 15 },
      geography: { points: 15 }, noteMatch: { points: 10 }, bonus: 25, previewScore: 100,
    },
    {
      score: 0, baseScore: 0, breakdown: { overall: 0, mc: 0, contract: 0, workload: 0 },
      geography: undefined, noteMatch: { points: 0 }, bonus: 0, previewScore: 0,
    },
  ]);
});

it('keeps all MC note points available even when both agents have full geography', () => {
  const closings = new Map([['a', sales], ['b', sales]]);
  const input = { ranked, now, mappings, closings, profiles: new Map([['b', strengths]]), needs: fullNeeds };
  const result = compareRouting(input);
  expect(result.candidates).toMatchObject([
    { geography: { points: 15 }, noteMatch: { points: 0 }, bonus: 15, previewScore: 54 },
    { geography: { points: 15 }, noteMatch: { points: 10, topics: ['First-time buyer', 'Septic', 'Well water'] }, bonus: 25, previewScore: 62.5 },
  ]);
  expect(result.suggestedId).toBe('b');
  expect(compareRouting({ ...input, needs: needs('') })).toMatchObject({
    suggestedId: 'a', candidates: [{ bonus: 15, previewScore: 54 }, { bonus: 15, noteMatch: { points: 0 }, previewScore: 52.5 }],
  });
});

it('can close a gap above ten, preserves the current pick on ties and skips cautioned challengers', () => {
  const input = {
    ranked: [agent('a', 70), agent('b', 50)], now, mappings, closings: new Map([['b', sales]]),
    profiles: new Map([['b', strengths]]), needs: fullNeeds,
  };
  expect(compareRouting(input)).toMatchObject({ originalId: 'a', suggestedId: 'b' });
  expect(compareRouting({ ...input, needs: needs('') })).toMatchObject({
    suggestedId: 'a', candidates: [{ previewScore: 52.5 }, { previewScore: 52.5 }],
  });
  expect(compareRouting({ ...input, ranked: [agent('a', 84), agent('b', 50)] }).suggestedId).toBe('a');
  const caution: RoutingFact = { ...fact, kind: 'caution', detail: 'Check first for septic systems' };
  expect(compareRouting({ ...input, profiles: new Map([['b', [...strengths, caution]]]) })).toMatchObject({
    suggestedId: 'a', candidates: [{ previewScore: 52.5 }, { previewScore: 62.5, checks: [expect.stringContaining('septic')] }],
  });
});

it('scores only explicit MC needs once across bio, experience and transaction evidence', () => {
  const sale: RoutingFact = {
    source: 'screenshot', kind: 'deal', side: 'buy', date: '2026-02-15', city: 'Aurora',
    zip: '80013', price: 450000, loan: 'FHA', propertyType: 'Condo',
  };
  const facts: RoutingFact[] = [sale, { ...sale, date: '2026-02-16' },
    { ...fact, source: 'bio', detail: 'I work with FHA buyers in Aurora.' },
    { ...fact, detail: 'FHA buyers' }];
  for (const note of ['', 'Looking in Aurora.', 'No condos.', 'Interested in VA financing.']) {
    expect(matchProfile(facts, needs(note), now)).toMatchObject({
      geography: { points: 12 }, noteMatch: { points: 0, topics: [] }, bonus: 12,
    });
  }
  expect(matchProfile(facts, needs('FHA buyer looking for an FHA-approved condo.'), now)).toMatchObject({
    geography: { points: 12 }, noteMatch: { points: 8, topics: ['Condo', 'FHA'] }, bonus: 20,
  });
  expect(matchProfile([sale], needs('Condo'), now).noteMatch).toMatchObject({ points: 4, dealTopics: ['Condo'] });
  expect(matchProfile([{ ...sale, side: 'sell' }, { ...sale, date: '2023-05-01' }], needs('Condo'), now).bonus).toBe(0);
});

it('uses explicit additional search areas and communication requests without inferring them from personal details', () => {
  const result = needs('Moving from Brush. Looking in Greeley for a home. Prefers a Spanish-speaking agent.');
  expect(result.cities).toEqual(['Aurora', 'Greeley']);
  expect(result.noteCities).toEqual(['Greeley']);
  expect(matchProfile([{ ...fact, detail: 'I speak Spanish and work in Greeley.' }], result, now)).toMatchObject({
    geography: { points: 3 }, noteMatch: { points: 4, topics: ['Spanish'] }, bonus: 7,
  });
  expect(needs('Lives in Greeley. Family speaks Spanish.').noteTopics).toEqual([]);
  expect(needs('No longer looking in Brush.').noteCities).toEqual([]);
});

it('respects the transaction side and cautions even when the property noun is negated', () => {
  const caution: RoutingFact = { source: 'bio', kind: 'caution', detail: 'No rural sellers', side: 'sell' };
  const travel: RoutingFact = { source: 'admin', kind: 'travel', side: 'both', detail: 'Up to 2hrs from 80014 over $350k, nearby if lower' };
  const input = needs('Rural property with a private well.');
  expect(matchProfile([caution], input, now).checks).toHaveLength(0);
  expect(matchProfile([caution], { ...input, side: 'sell' }, now).checks).toHaveLength(1);
  for (const price of [null, 300000, 350000, 500000]) {
    expect(matchProfile([travel], { ...input, price }, now)).toMatchObject({
      bonus: 0, noteMatch: { points: 0 }, matches: [], checks: [], travel: [travel.detail],
    });
  }
});

it('caps evidence, counts duplicates once and excludes the wrong side, old or future closings', () => {
  const deal: RoutingFact = { kind: 'deal', source: 'screenshot', side: 'buy', date: '2026-02-23', city: 'Aurora', zip: '80013', price: 440000, loan: 'FHA' };
  const result = matchProfile([fact, fact, deal, deal, { ...deal, side: 'sell' },
    { ...deal, date: '2023-05-01' }, { ...deal, date: '2027-12-31' }], needs('Septic and private wells.'), now);
  expect(result.matches).toHaveLength(1);
  expect(result.context).toEqual([expect.stringContaining('1 comparable transaction')]);
  expect(result).toMatchObject({ geography: { points: 12 }, noteMatch: { points: 8 }, bonus: 20 });
});

it('preserves the deal for admin review and warns when only the opposite agent matches the profile', () => {
  const lines = ['ADDRESS', 'DATE', 'SIDE', 'BUYER AGENT', 'LIST AGENT', 'SOLD PRICE', 'TYPE']
    .map((text, x) => ({ text, x: x / 8, y: 0.1 })).concat(
      ['555 Example St Lakewood, CO 80214', 'Jan 7, 2026', 'Buying', 'Demo Agent', 'Other Agent', '$540k', 'Conventional']
        .map((text, x) => ({ text, x: x / 8, y: 0.3 })));
  const exact = labTransactions(lines, 'Demo Agent');
  expect(exact.facts).toEqual([{
    kind: 'deal', side: 'buy', source: 'screenshot', city: 'Lakewood', zip: '80214', price: 540000, date: '2026-01-07', loan: 'Conventional',
    address: '555 Example St Lakewood, CO 80214', state: 'CO',
  }]);
  const key = routingFactKey(exact.facts[0]);
  expect(exact.agentWarnings?.[key]).toBeUndefined();
  const mismatch = labTransactions(lines, 'Other Agent');
  expect(mismatch.facts).toEqual(exact.facts);
  expect(mismatch.agentWarnings?.[key]).toContain('Demo Agent');
});

describe('admin preview endpoint', () => {
  const id = new Types.ObjectId();
  function call(body: unknown = {}) {
    return POST(new NextRequest('http://localhost/api/test', {
      method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body),
    }), { params: { id: String(id) } });
  }
  const referral = {
    _id: id, inboundEmail: { messageId: 'message' }, notes: [note], loanType: 'FHA', lookingInZip: '80013',
  };
  function signIn(role: string) {
    jest.mocked(getCurrentSession).mockResolvedValue({ user: { id: String(id), role } } as Session);
  }
  beforeEach(() => {
    signIn('admin');
    jest.spyOn(User.collection, 'findOne').mockResolvedValue({ _id: id, role: 'admin' });
    jest.spyOn(Referral, 'findOne').mockReturnValue({ select: () => ({ lean: async () => referral }) } as never);
    jest.spyOn(InboundReferralMessage, 'findOne').mockReturnValue({ lean: async () => ({ fields: [{ value: 'Looking for septic and private wells.' }] }) } as never);
    jest.mocked(readAhaAgentMappings).mockResolvedValue(mappings);
    jest.mocked(readRoutingProfiles).mockResolvedValue({ profiles, manualZips: new Map() });
    jest.mocked(recordedClosings).mockResolvedValue(new Map());
    jest.mocked(buildAgentRecommendations).mockResolvedValue({ recommendations: ranked, totals: { eligible: 2 } } as never);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('loads only the original Notes field for this message and referral, with an unsaved comparison option', async () => {
    const response = await call();
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toMatchObject({ originalEmail: true, suggestedId: 'b' });
    expect(Referral.findOne).toHaveBeenCalledWith(expect.objectContaining({ org: 'AHA', ahaBucket: 'AHA', 'inboundEmail.channel': 'AHA', origin: 'admin', deletedAt: null }));
    expect(InboundReferralMessage.findOne).toHaveBeenCalledWith(
      { _id: 'message', referralId: id }, { fields: { $elemMatch: { label: 'notes' } } });
    expect(buildAgentRecommendations).toHaveBeenCalledWith(expect.objectContaining({ fubPermitted: false, autoAssignAha: true }));
    expect(recordedClosings).toHaveBeenCalledWith(['a', 'b'], expect.any(Object), String(id));
    expect((await call({ testZip: '80012' })).status).toBe(400);
    expect(await (await call({ testNote: '' })).json()).toMatchObject({ suggestedId: 'a' });
    expect(await (await call({ testNote: 'Condo' })).json()).toMatchObject({ suggestedId: 'a', needs: { noteTopics: ['Condo'] } });
    expect((await call({ assign: 'b' })).status).toBe(400);
  });

  it('uses the automatic decision on the read-only Suggested agent card without disclosing admin evidence or accepting overrides', async () => {
    const stored = {
      ...referral, clientType: 'Buyer', org: 'AHA', origin: 'admin', ahaBucket: 'AHA',
      inboundEmail: { messageId: 'message', channel: 'AHA' },
    };
    jest.spyOn(Referral, 'findById').mockReturnValue({ select: () => ({
      populate: () => ({ lean: async () => stored }),
    }) } as never);
    const write = jest.spyOn(Referral, 'updateOne');
    const request = new NextRequest('http://localhost/api/test?mcId=none&zips=99999&testNote=Condo', {
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    const get = () => GET(request, { params: { id: String(id) } });
    const actual = await (await get()).json();
    expect(actual).toMatchObject({
      state: 'ready', policyVersion: 'aha-auto-assign-v2', inputs: { zips: ['80013'] },
      recommendations: [{ agentId: 'b', rank: 1, score: 45.5 }, { agentId: 'a', rank: 2, score: 39 }],
    });
    expect(JSON.stringify(actual)).not.toMatch(/private wells|Saved note|fubUserId|matches|imported|checking/i);
    expect(buildAgentRecommendations).toHaveBeenCalledWith(expect.objectContaining({
      mcOverride: undefined, zipOverride: null, autoAssignAha: true, fubPermitted: false,
    }));
    jest.mocked(readAhaAgentMappings).mockResolvedValue([]);
    expect(await (await get()).json()).toMatchObject({ state: 'no_candidates', recommendations: [] });
    expect(write).not.toHaveBeenCalled();
  });

  it('never looks up the raw email for a hidden import', async () => {
    jest.spyOn(Referral, 'findOne').mockReturnValue({ select: () => ({ lean: async () => ({ ...referral, notes: [{ ...note, hiddenFromAgent: true }] }) }) } as never);
    expect(await (await call()).json()).toMatchObject({ imported: '', suggestedId: 'a' });
    expect(InboundReferralMessage.findOne).not.toHaveBeenCalled();
  });

  it('can promote a native closing ahead of coverage even with no approved profiles, keeping addresses private', async () => {
    jest.mocked(readRoutingProfiles).mockResolvedValue({ profiles: new Map(), manualZips: new Map([['a', ['80013']]]) });
    jest.mocked(recordedClosings).mockResolvedValue(new Map([['b', [{
      side: 'buy', zip: '80013', date: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      city: 'Aurora', address: '112 Private St', price: 330000, currentReferral: false,
    }]]]));
    const result = await (await call()).json();
    expect(result).toMatchObject({ originalId: 'a', suggestedId: 'b', candidates: [
      { id: 'a', bonus: 3, previewScore: 42, geography: { reason: 'Covers 80013' } },
      { id: 'b', bonus: 12, previewScore: 49.5, geography: { reason: '1 buyer closing in 80013' } },
    ] });
    expect(JSON.stringify(result)).not.toContain('112 Private St');
  });

  it.each(['manager', 'mc', 'agent', 'viewer'])('denies %s before reading client or routing records', async role => {
    signIn(role);
    expect((await call()).status).toBe(403);
    expect(Referral.findOne).not.toHaveBeenCalled();
    expect(readRoutingProfiles).not.toHaveBeenCalled();
    expect(recordedClosings).not.toHaveBeenCalled();
  });
});
