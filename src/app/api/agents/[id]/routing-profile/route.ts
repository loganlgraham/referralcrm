import { NextRequest } from 'next/server';
import { z } from 'zod';

import { routingFactSchema } from '@/lib/routing-preview/types';
import { listedArea } from '@/lib/routing-preview/coverage';
import { authorizeRoutingAgent, routingJson } from '@/lib/server/routing-access';
import { readRoutingProfile, replaceRoutingFacts } from '@/lib/server/routing-profiles';
import { readAgentCoverage, routingCityIndex } from '@/lib/server/routing-coverage';
import { linkDealOfficers, readRoutingMcs } from '@/lib/server/routing-mcs';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({
  version: z.number().int().nonnegative().safe(),
  facts: z.array(routingFactSchema).max(500),
}).strict();

async function handle(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await authorizeRoutingAgent(request, params.id);
    if ('error' in auth) return auth.error;
    const agentId = String(auth.agent._id);
    if (request.method === 'GET') {
      const [profile, coverage, mcs] = await Promise.all([
        readRoutingProfile(agentId), readAgentCoverage(agentId), readRoutingMcs(),
      ]);
      return routingJson({ ...profile, coverage, mcs, cityIndex: routingCityIndex });
    }

    const review = reviewSchema.safeParse(await request.json().catch(() => null));
    if (!review.success) return routingJson({ error: 'Check the entries and try again.' }, 422);
    if (review.data.facts.some(fact => fact.kind === 'coverage' && !listedArea(fact.detail, routingCityIndex))) {
      return routingJson({ error: 'Check the coverage list. Each location needs a recognized Colorado city or ZIP.' }, 422);
    }
    const mcs = await readRoutingMcs();
    const facts = linkDealOfficers(review.data.facts, mcs);
    const ids = new Set(mcs.map(mc => mc.id));
    if (facts.some(fact => fact.kind === 'deal' && fact.mcId && !ids.has(fact.mcId))) {
      return routingJson({ error: 'A selected MC is no longer active. Check the match or leave it unlinked.' }, 422);
    }
    const result = await replaceRoutingFacts(agentId, auth.userId, review.data.version, facts);
    if ('error' in result) return routingJson({ error: result.error }, result.status);
    return routingJson({ ...result.profile, coverage: await readAgentCoverage(agentId), mcs, cityIndex: routingCityIndex });
  } catch {
    return routingJson({ error: 'The routing profile is unavailable. Try again.' }, 500);
  }
}

export { handle as GET, handle as PATCH };
