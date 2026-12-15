import type { NextRequest } from 'next/server';
import { sameClosing } from '@/lib/routing-preview/deal-identity';
import { routingFactKey } from '@/lib/routing-preview/types';
import { authorizeRoutingAgent, routingJson } from '@/lib/server/routing-access';
import { analyzeRequest, cleanScreenshot, extractRoutingDraft, maxImageBytes } from '@/lib/server/routing-extraction';
import { existingDealKeys, readRoutingProfile } from '@/lib/server/routing-profiles';
import { linkDealOfficers, readRoutingMcs } from '@/lib/server/routing-mcs';
import { transactionAgentName } from '@/lib/server/routing-transaction';
import { Agent } from '@/models/agent';

/** Read-only. Only the separate approval action can change a routing profile. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const auth = await authorizeRoutingAgent(request, params.id);
    if ('error' in auth) return auth.error;
    if (Number(request.headers.get('content-length')) > maxImageBytes * 4 / 3 + 1024) {
      return routingJson({ error: 'Choose a screenshot no larger than 3 MB.' }, 413);
    }
    const body = analyzeRequest.safeParse(await request.json().catch(() => null));
    if (!body.success) return routingJson({ error: 'Check the text or screenshot and try again.' }, 422);
    const input = body.data;
    const profile = await readRoutingProfile(params.id);
    if (input.source === 'bio' && !profile.bio.trim()) return routingJson({ error: 'There is no agent bio to review.' }, 422);
    let draft;
    if (input.source === 'screenshot') {
      const image = await cleanScreenshot(input.image);
      if (!image) return routingJson({ error: 'Choose a valid PNG, JPEG or WebP screenshot up to 3 MB.' }, 422);
      draft = await extractRoutingDraft({ source: input.source, image }, auth.agent.name);
    } else {
      const text = input.source === 'bio' ? profile.bio : input.text;
      draft = await extractRoutingDraft({ source: input.source, text }, auth.agent.name);
    }

    if (draft.mismatch) {
      const { nameKey, count, side } = draft.mismatch;
      const roster = await Agent.find({ ahaDesignation: 'AHA', active: { $ne: false } })
        .select('name').lean<{ _id: unknown; name: string }[]>();
      const matches = roster.filter(agent => agent.name && transactionAgentName(agent.name) === nameKey);
      if (matches.length === 1 && String(matches[0]._id) !== params.id) {
        const agent = matches[0];
        const subject = count === 1 ? 'This row lists' : `All ${count} rows list`;
        const role = side === 'buy' ? ' as the buyer’s agent' : side === 'sell' ? ' as the listing agent' : ' on the indicated side';
        return routingJson({
          facts: [],
          warnings: [`${subject} ${agent.name}${role}. You’re viewing ${auth.agent.name}’s profile. Nothing was saved.`],
          suggestedProfile: { id: String(agent._id), name: agent.name },
        });
      }
    }
    const [seen, mcs] = await Promise.all([
      existingDealKeys(params.id, draft.facts),
      draft.facts.some(fact => fact.kind === 'deal' && fact.loanOfficer) ? readRoutingMcs() : Promise.resolve([]),
    ]);
    const alreadyApproved = new Set(profile.facts.map(routingFactKey));
    if (draft.facts.length && draft.facts.every(fact => alreadyApproved.has(routingFactKey(fact)))) {
      const count = draft.facts.length;
      const subject = count === 1 ? 'This entry is' : `All ${count} entries are`;
      return routingJson({ facts: [], warnings: [`${subject} already approved on this profile. No changes were made.`, ...draft.warnings] });
    }
    for (const key of alreadyApproved) seen.add(key);
    const knownDeals = profile.facts.filter(fact => fact.kind === 'deal');
    const facts = draft.facts.filter(fact => {
      const key = routingFactKey(fact);
      if (seen.has(key)) return false;
      if (fact.kind === 'deal') {
        if (knownDeals.some(other => sameClosing(other, fact))) return false;
        knownDeals.push(fact);
      }
      seen.add(key);
      return true;
    });
    const skipped = draft.facts.length - facts.length;
    if (skipped) draft.warnings.push(`Skipped ${skipped} possible duplicate${skipped === 1 ? '' : 's'} in this submission or already in Referrio.`);
    return routingJson({ facts: linkDealOfficers(facts, mcs), warnings: draft.warnings });
  } catch {
    return routingJson({ error: 'Unable to review this information. Try again or add details manually.' }, 500);
  }
}
