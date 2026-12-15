import { isDeepStrictEqual } from 'node:util';
import { Types } from 'mongoose';

import { sameClosing } from '@/lib/routing-preview/deal-identity';
import { routingFactKey, type RoutingFact } from '@/lib/routing-preview/types';
import { recordedClosings } from '@/lib/server/routing-closings';
import { routingCoverage } from '@/lib/server/routing-coverage';
import { applyRoutingCoverage, mergeRoutingCoverage } from '@/lib/server/routing-coverage-sync';
import { verifiedDealLocation } from '@/lib/server/routing-transaction';
import { Agent } from '@/models/agent';
import { AgentRoutingProfile, type ReviewedRoutingFact, type RoutingProfile, type RoutingCoverage } from '@/models/agent-routing-profile';

export async function readRoutingProfile(agentId: string) {
  const profile = await AgentRoutingProfile.findById(agentId).select('bio version facts.data').lean();
  return {
    bio: profile?.bio ?? '',
    version: profile?.version ?? 0,
    facts: profile?.facts?.map(entry => entry.data) ?? [],
  };
}

export async function readRoutingProfiles(agentIds: string[]) {
  const profiles = new Map<string, RoutingFact[]>();
  const manualZips = new Map<string, string[]>();
  if (!agentIds.length) return { profiles, manualZips };
  const filter = { _id: { $in: agentIds } };
  const [reviews, agents] = await Promise.all([
    AgentRoutingProfile.find(filter).select('facts.data addedCoverage.zipCoverage').lean(),
    Agent.find(filter).select('zipCoverage').lean<{ _id: Types.ObjectId; zipCoverage?: string[] }[]>(),
  ]);
  // ZIPs copied from approved facts must retain their original side and date limits.
  // Only independently entered ZIPs count as general stated coverage.
  const generated = new Map<string, Set<string>>();
  for (const row of reviews) {
    const id = String(row._id);
    profiles.set(id, row.facts?.map(entry => entry.data) ?? []);
    generated.set(id, new Set(row.addedCoverage?.zipCoverage));
  }
  for (const row of agents) {
    const id = String(row._id);
    manualZips.set(id, (row.zipCoverage ?? []).filter(zip => !generated.get(id)?.has(zip)));
  }
  return { profiles, manualZips };
}

/** Return only keys from the submitted rows, never client details from Referrio. */
export async function existingDealKeys(agentId: string, facts: RoutingFact[]): Promise<Set<string>> {
  const deals = facts.filter(fact => fact.kind === 'deal');
  const keys = new Set<string>();
  if (!deals.length) return keys;
  const days = deals.map(deal => deal.date).sort();
  const records = await recordedClosings([agentId], { from: days[0], through: days[days.length - 1] });
  const recorded = records.get(agentId) ?? [];
  for (const deal of deals) {
    if (recorded.some(row => sameClosing(row, deal))) keys.add(routingFactKey(deal));
  }
  return keys;
}

// Version zero means no record exists yet. The unique _id resolves competing first writes.
async function saveProfile(
  agentId: string,
  current: RoutingProfile | null,
  updates: { bio?: string; facts: ReviewedRoutingFact[] },
): Promise<boolean> {
  const version = current?.version ?? 0;
  const approved = routingCoverage(updates.facts.map(entry => entry.data));
  const _id = new Types.ObjectId(agentId);
  try {
    return await AgentRoutingProfile.db.transaction(async session => {
      // Re-read on transaction retries so a concurrent manual coverage edit is never rolled back.
      const agent = await Agent.findOne({ _id, ...(updates.bio === undefined ? { ahaDesignation: 'AHA' } : {}) })
        .select('zipCoverage coverageLocations').session(session).lean<Partial<RoutingCoverage> | null>();
      if (!agent) return false;
      const before = { zipCoverage: agent.zipCoverage ?? [], coverageLocations: agent.coverageLocations ?? [] };
      const { next, added } = mergeRoutingCoverage(before, current?.addedCoverage, approved);
      const result = await AgentRoutingProfile.updateOne(
        { _id, version },
        { $set: { ...updates, version: version + 1, addedCoverage: added } },
        { upsert: version === 0, runValidators: true, session },
      );
      if (result.modifiedCount !== 1 && result.upsertedCount !== 1) return false;
      await applyRoutingCoverage(_id, before, next, session);
      return true;
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) return false;
    throw error;
  }
}

export async function readRoutingBio(agentId: string) {
  const profile = await AgentRoutingProfile.findById(agentId).select('bio version').lean();
  return { bio: profile?.bio ?? '', version: profile?.version ?? 0 };
}

export async function saveRoutingBio(agentId: string, bio: string): Promise<boolean> {
  const current = await AgentRoutingProfile.findById(agentId).lean();
  if ((current?.bio ?? '') === bio) return true;
  const facts = current?.facts.filter(entry => entry.data.source !== 'bio') ?? [];
  return saveProfile(agentId, current, { bio, facts });
}

export async function replaceRoutingFacts(agentId: string, userId: string, version: number, facts: RoutingFact[]) {
  const current = await AgentRoutingProfile.findById(agentId).lean();
  const conflict = { error: 'This profile changed. Reload it before saving again.', status: 409 };
  if ((current?.version ?? 0) !== version) return conflict;
  if (!current?.bio && facts.some(fact => fact.source === 'bio')) {
    return { error: 'This agent has no bio to review.', status: 422 };
  }
  if (new Set(facts.map(routingFactKey)).size !== facts.length) {
    return { error: 'Remove duplicate entries before saving.', status: 422 };
  }

  const previous = new Map(current?.facts?.map(entry => [routingFactKey(entry.data), entry]));
  const reviewedBy = new Types.ObjectId(userId);
  const reviewedAt = new Date();
  const added: RoutingFact[] = [];
  const reviewed = facts.map(data => {
    const original = previous.get(routingFactKey(data));
    if (original && isDeepStrictEqual(original.data, data)) return original;
    added.push(data);
    return { data, reviewedBy, reviewedAt, reviewedVersion: version + 1 };
  });
  // Do not let a legacy transaction block an unrelated profile edit.
  if (added.some(fact => fact.kind === 'deal' && !verifiedDealLocation(fact))) {
    return { error: 'Check the transaction ZIP and state against the address. Use a recognized ZIP and its matching state.', status: 422 };
  }
  const deals = facts.filter(fact => fact.kind === 'deal');
  if (added.some(fact => fact.kind === 'deal' && deals.some(other => other !== fact && sameClosing(other, fact)))) {
    return { error: 'This transaction appears more than once. Check the address and unit before saving.', status: 422 };
  }
  if ((await existingDealKeys(agentId, added)).size) {
    return { error: 'A matching deal is already in Referrio. Remove it before saving.', status: 422 };
  }
  if (!(await saveProfile(agentId, current, { facts: reviewed }))) return conflict;
  return { profile: { bio: current?.bio ?? '', version: version + 1, facts } };
}
