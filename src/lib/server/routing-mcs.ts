import { LenderMC } from '@/models/lender';
import { resolveRoutingMc, type RoutingMc } from '@/lib/routing-preview/mc';
import type { RoutingFact } from '@/lib/routing-preview/types';

export async function readRoutingMcs(): Promise<RoutingMc[]> {
  const docs = await LenderMC.find({ active: { $ne: false } }).select('_id name').sort({ name: 1 })
    .lean<{ _id: unknown; name?: string }[]>();
  return docs.flatMap(doc => doc.name?.trim() ? [{ id: String(doc._id), name: doc.name.trim() }] : []);
}

export function linkDealOfficers(facts: RoutingFact[], mcs: RoutingMc[]): RoutingFact[] {
  return facts.map(fact => {
    if (fact.kind !== 'deal' || !fact.loanOfficer || fact.mcId !== undefined) return fact;
    const match = resolveRoutingMc(fact.loanOfficer, mcs);
    return match ? { ...fact, mcId: match.id } : fact;
  });
}
