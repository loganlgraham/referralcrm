import { routingCityIndex } from '@/lib/routing-preview/city-index';
import { routingCoverage as deriveCoverage } from '@/lib/routing-preview/coverage';
import type { RoutingFact } from '@/lib/routing-preview/types';
import { Agent } from '@/models/agent';

export { routingCityIndex };

export function routingCoverage(facts: readonly RoutingFact[]) {
  return deriveCoverage(facts, routingCityIndex);
}

export async function readAgentCoverage(agentId: string) {
  const agent = await Agent.findById(agentId).select('coverageLocations zipCoverage').lean<{
    coverageLocations?: {label: string; zipCodes: string[]}[];
    zipCoverage?: string[];
  } | null>();
  const areas = agent?.coverageLocations ?? [];
  const listed = new Set(areas.flatMap(area => area.zipCodes));
  return [...areas, ...(agent?.zipCoverage ?? []).filter(zip => !listed.has(zip)).map(zip => ({ label: zip, zipCodes: [zip] }))];
}
