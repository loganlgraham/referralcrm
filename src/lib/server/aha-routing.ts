import type { AgentRecommendationResponse } from '@/lib/recommendations/agent-recommendation-response';
import { closingWindow } from '@/lib/routing-preview/geography';
import { compareRouting, type RoutingPreviewData } from '@/lib/routing-preview/match';
import { importedMcNote, referralNeeds } from '@/lib/routing-preview/needs';
import { buildAgentRecommendations, type RecommendationReferral } from '@/lib/server/agent-recommendations';
import { readAhaAgentMappings } from '@/lib/server/mock-fub-send';
import { recordedClosings } from '@/lib/server/routing-closings';
import { readRoutingProfiles } from '@/lib/server/routing-profiles';
import { InboundReferralMessage } from '@/models/inbound-referral-message';
import { AHA_ROUTING_VERSION, PREVIEW_POINTS } from '@/lib/routing-preview/scoring';

export type AhaRoutingReferral = RecommendationReferral & {
  clientType: 'Buyer' | 'Seller' | 'Both';
  loanType?: string;
  estPurchasePriceCents?: number;
  notes?: Parameters<typeof importedMcNote>[0];
  inboundEmail?: { messageId: string; channel?: unknown } | null;
};

/** One read-only decision for intake, the staff suggestion, and the admin comparison.
 * Only the comparison handler supplies hypothetical values. */
export async function buildAhaRouting(referral: AhaRoutingReferral, test: { testNote?: string; testZip?: string } = {}) {
  const messageId = referral.inboundEmail?.messageId;
  if (!messageId) throw new Error('Missing AHA intake');
  const visible = importedMcNote(referral.notes ?? []);
  const now = new Date();
  const [ranking, mappings, message] = await Promise.all([
    buildAgentRecommendations({ referral, mcOverride: undefined, zipOverride: null, fubPermitted: false, autoAssignAha: true, now }),
    readAhaAgentMappings(),
    visible ? InboundReferralMessage.findOne({
      _id: messageId, referralId: referral._id,
    }, { fields: { $elemMatch: { label: 'notes' } } }).lean<{ fields?: { value?: string }[] } | null>() : null,
  ]);
  const original = message?.fields?.[0]?.value?.trim();
  const imported = importedMcNote(referral.notes ?? [], original);
  const agentIds = ranking.recommendations.filter(agent => agent.adequateHistory).map(agent => agent.agentId);
  const [{ profiles, manualZips }, closings] = await Promise.all([
    readRoutingProfiles(agentIds),
    recordedClosings(agentIds, closingWindow(now), String(referral._id)),
  ]);
  const price = referral.estPurchasePriceCents;
  const needs = referralNeeds({
    side: referral.clientType === 'Seller' ? 'sell' : 'buy',
    price: price && price > 0 ? Math.round(price / 100) : null,
    zips: test.testZip ? [test.testZip] : [referral.lookingInZip ?? '', ...(referral.lookingInZips ?? [])],
    loanType: referral.loanType ?? '',
    note: test.testNote ?? imported,
  });
  if (ranking.inputs?.mcId && ranking.inputs.mcName) {
    needs.mc = { id: ranking.inputs.mcId, name: ranking.inputs.mcName };
  }
  const comparison = {
    ...compareRouting({ ranked: ranking.recommendations, mappings, profiles, closings, manualZips, needs, now }),
    imported, needs, originalEmail: Boolean(original), poolSize: ranking.totals.eligible,
  } satisfies RoutingPreviewData;

  return { comparison, ranking, mappings };
}

/** No notes, private profile text, transaction details or FUB identifiers leave
 * the admin comparison. Staff see only scores for verified, eligible agents. */
export async function ahaEmailSuggestions(referral: AhaRoutingReferral): Promise<AgentRecommendationResponse> {
  const { comparison, ranking } = await buildAhaRouting(referral);
  const agents = new Map(ranking.recommendations.map(entry => [entry.agentId, entry]));
  const ordered = [...comparison.candidates].sort((left, right) =>
    Number(right.id === comparison.suggestedId) - Number(left.id === comparison.suggestedId)
      || right.previewScore - left.previewScore);
  const recommendations = ordered.slice(0, 25).map((candidate, index) => {
    const { id, previewScore, baseScore, breakdown, geography, noteMatch, checks } = candidate;
    const agent = agents.get(id)!;
    const points = PREVIEW_POINTS;
    return {
      ...agent,
      rank: index + 1,
      score: previewScore,
      baseScore,
      outcomeScore: Math.round((breakdown.overall + breakdown.mc + breakdown.contract) * 10) / 10,
      reasons: [
        `Routing score ${previewScore.toFixed(1)} / 100`,
        `Overall close rate ${breakdown.overall.toFixed(1)}/${points.overall} · With this MC ${breakdown.mc.toFixed(1)}/${points.mc}`,
        `Contract rate ${breakdown.contract.toFixed(1)}/${points.contract} · Workload ${breakdown.workload.toFixed(1)}/${points.workload}`,
        `Geography ${geography?.points ?? 0}/${points.geography} · MC note match ${noteMatch.points}/${points.noteMatch}`,
        ...(checks.length ? ['Check the agent’s preferences before assigning.'] : []),
      ],
    };
  });
  return {
    ...ranking, policyVersion: AHA_ROUTING_VERSION, provisional: false,
    state: recommendations.length ? 'ready' : 'no_candidates',
    recommendations, inputs: { ...ranking.inputs, zips: comparison.needs.zips },
    totals: { ...ranking.totals, eligible: ordered.length },
  };
}
