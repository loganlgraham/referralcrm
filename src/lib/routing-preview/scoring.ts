import type { AgentRecommendation } from '@/lib/recommendations/agent-policy';

export const AHA_ROUTING_VERSION = 'aha-auto-assign-v2';

export const PREVIEW_POINTS = {
  overall: 30,
  mc: 15,
  contract: 15,
  workload: 15,
  geography: 15,
  noteMatch: 10,
} as const;

export const GEOGRAPHY_POINTS = {
  threeOrMore: PREVIEW_POINTS.geography,
  oneOrTwo: 12,
  nearby: 9,
  coverage: 3,
} as const;

export const POINTS_PER_NEED = 4;

/** Weight the normalized performance factors directly, never the previous
 * weighted score. Round the subtotal once so the displayed total decides ties. */
export function previewPerformance(factors: AgentRecommendation['factors']) {
  const breakdown = {
    overall: factors.overall.points * PREVIEW_POINTS.overall / 100,
    mc: factors.mc.points * PREVIEW_POINTS.mc / 100,
    contract: factors.contract.points * PREVIEW_POINTS.contract / 100,
    workload: factors.workload.points * PREVIEW_POINTS.workload / 100,
  };
  const total = breakdown.overall + breakdown.mc + breakdown.contract + breakdown.workload;
  return { breakdown, baseScore: Math.round(total * 10) / 10 };
}
