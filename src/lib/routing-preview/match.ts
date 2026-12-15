import { resolveVerifiedAgentMapping, type AgentFubMapping } from '@/lib/fub/fub-send-policy';
import { compareRecommendations, type AgentRecommendation } from '@/lib/recommendations/agent-policy';
import { languageTopics, topicsIn, type ReferralNeeds } from './needs';
import type { RoutingFact } from './types';
import { geographicFit, uniqueClosings, type Closing, type RecordedClosing } from './geography';
import { listedArea } from './coverage';
import { routingCityIndex } from './city-index';
import { POINTS_PER_NEED, PREVIEW_POINTS, previewPerformance } from './scoring';

const formatPrice = (amount: number) => '$' + amount.toLocaleString('en-US');

// Show similar sales for context. Referral fields alone never earn MC note points.
function comparableDeals(deals: Closing[], needs: ReferralNeeds) {
  const related = deals.map(deal => {
    const exactZip = needs.zips.includes(deal.zip);
    const market = exactZip || needs.cities.some(city => city.toLowerCase() === deal.city.toLowerCase());
    const similarPrice = needs.price !== null && deal.price !== null && Math.abs(deal.price - needs.price) <= needs.price * 0.15;
    const financing = needs.loan && deal.loan && topicsIn(deal.loan).includes(needs.loan);
    const property = deal.propertyType && topicsIn(deal.propertyType).some(topic => needs.noteTopics.includes(topic));
    const count = Number(market) + Number(similarPrice) + Number(Boolean(financing)) + Number(Boolean(property));
    return { deal, exactZip, count };
  }).filter(row => row.count >= 2).sort((a, b) => b.count - a.count || Number(b.exactZip) - Number(a.exactZip) || b.deal.date.localeCompare(a.deal.date));
  if (!related.length) return null;
  const samples = related.slice(0, 2).map(({ deal }) =>
    [[deal.city, deal.zip].filter(Boolean).join(' '), deal.price && formatPrice(deal.price), deal.loan, deal.propertyType, deal.date.slice(0, 4)].filter(Boolean).join(' · '));
  return related.length + (related.length === 1 ? ' comparable transaction' : ' comparable transactions') + ' — ' + samples.join(' / ');
}

export function matchProfile(
  facts: RoutingFact[], needs: ReferralNeeds, now: Date, records: RecordedClosing[] = [], manualZips: string[] = [],
) {
  const matches = new Set<string>();
  const checks = new Set<string>();
  const travel = new Set<string>();
  const uploads = facts.filter(fact => fact.kind === 'deal');
  const requested = new Set(needs.noteTopics);
  const profileTopics = new Set<string>();
  let coverage = '';
  for (const fact of facts) {
    if (fact.side !== 'both' && fact.side !== needs.side) continue;
    if (fact.kind === 'deal') continue;
    if (fact.kind === 'travel') {
      // Never interpret a travel exception as an unconditional price floor.
      travel.add(fact.detail);
      continue;
    }
    if (fact.kind === 'coverage') {
      const area = listedArea(fact.detail, routingCityIndex);
      if (!area) continue;
      const city = area.label.replace(/, CO$/, '');
      const zip = area.zipCodes.find(value => needs.zips.includes(value));
      if (zip || (!/\d/.test(fact.detail) && needs.cities.includes(city))) {
        coverage ||= city + (zip ? ' · ' + zip : '');
      }
      continue;
    }
    const market = [...needs.cities, ...needs.zips].find(value =>
      (' ' + fact.detail.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + value.toLowerCase() + ' '));
    // Keep cautions on a known loan even when the MC did not mention it in the note.
    const common = [...topicsIn(fact.detail, fact.kind === 'caution'), ...languageTopics(fact.detail, 'profile')]
      .filter(topic => requested.has(topic) || (fact.kind === 'caution' && topic === needs.loan));
    if (!common.length && !market) continue;
    const source = fact.source === 'bio' ? 'Bio' : fact.source === 'admin' ? 'Admin' : 'Screenshot';
    const reason = source + ' · ' + fact.detail;
    if (fact.kind === 'caution') {
      checks.add(reason);
    } else {
      if (market) coverage ||= market;
      common.forEach(topic => profileTopics.add(topic));
      if (common.length) matches.add(reason);
    }
  }
  coverage ||= needs.zips.find(zip => manualZips.includes(zip)) ?? '';
  const recent = uniqueClosings(records, uploads, needs.side, now);
  const geography = geographicFit(recent, needs.zips, coverage);
  // A single need earns credit once, even if it appears in the bio, multiple
  // approved entries and several closings. Geography has its own separate cap.
  const dealTopics = new Set<string>();
  if (requested.size) {
    for (const deal of recent) {
      for (const detail of [deal.loan, deal.propertyType]) {
        if (!detail) continue;
        for (const topic of topicsIn(detail)) {
          if (requested.has(topic)) dealTopics.add(topic);
        }
      }
    }
  }
  const topics = [...requested].filter(topic => profileTopics.has(topic) || dealTopics.has(topic));
  const noteMatch = {
    points: Math.min(PREVIEW_POINTS.noteMatch, POINTS_PER_NEED * topics.length),
    topics, dealTopics: [...dealTopics],
  };
  // Show prior MC work and similar transactions separately from scored matches.
  const context: string[] = [];
  const withMc = needs.mc ? recent.filter(deal => deal.mcId === needs.mc?.id).length : 0;
  if (withMc && needs.mc) context.push(withMc + ' previous ' + (withMc === 1 ? 'transaction' : 'transactions') + ' with ' + needs.mc.name + ' · this referral’s MC');
  const transactions = comparableDeals(recent, needs);
  if (transactions) context.push(transactions);
  const bonus = (geography?.points ?? 0) + noteMatch.points;
  return { matches: [...matches], checks: [...checks], travel: [...travel], context, geography, noteMatch, bonus };
}

export function compareRouting(input: {
  ranked: AgentRecommendation[];
  mappings: AgentFubMapping[];
  profiles: Map<string, RoutingFact[]>;
  closings?: Map<string, RecordedClosing[]>;
  manualZips?: Map<string, string[]>;
  needs: ReferralNeeds;
  now: Date;
}) {
  // Automatic assignment and the staff suggestion share the same verified pool.
  const candidates = input.ranked.filter(agent => agent.adequateHistory).sort(compareRecommendations)
    .filter(agent => resolveVerifiedAgentMapping(input.mappings, agent.agentId).state === 'ready')
    .map(agent => {
      const facts = input.profiles.get(agent.agentId) ?? [];
      const { breakdown, baseScore } = previewPerformance(agent.factors);
      const fit = matchProfile(facts, input.needs, input.now, input.closings?.get(agent.agentId), input.manualZips?.get(agent.agentId));
      return {
        id: agent.agentId, name: agent.name, score: agent.score, hasProfile: facts.length > 0,
        ...fit, breakdown, baseScore, previewScore: Math.round((baseScore + fit.bonus) * 10) / 10,
      };
    });
  const original = candidates[0];
  let suggested = original;
  if (original) {
    for (const candidate of candidates.slice(1)) {
      // The new performance weights alone can change the pick. Starting in
      // automatic order gives that order priority on equal preview totals.
      if (!candidate.checks.length && candidate.previewScore > suggested.previewScore) suggested = candidate;
    }
  }
  return { candidates, originalId: original?.id ?? null, suggestedId: suggested?.id ?? null };
}

export type RoutingPreviewData = ReturnType<typeof compareRouting> & {
  needs: ReferralNeeds;
  imported: string;
  originalEmail: boolean;
  poolSize: number;
};
