import { isDeepStrictEqual } from 'node:util';
import type { ClientSession, Types } from 'mongoose';
import { lookup } from 'zipcodes';

import { Agent } from '@/models/agent';
import type { RoutingCoverage } from '@/models/agent-routing-profile';
import { Zip } from '@/models/zip';

type Area = RoutingCoverage['coverageLocations'][number];

function areaKey(area: Area): string {
  const label = area.label.trim().toLowerCase().replace(/[\s,]+/g, ' ');
  const state = area.zipCodes.length ? lookup(area.zipCodes[0])?.state.toLowerCase() : undefined;
  return state && !label.endsWith(' ' + state) ? label + ' ' + state : label;
}

/** Subtract only our previous contributions from today's coverage, then add the current approvals. */
export function mergeRoutingCoverage(
  current: RoutingCoverage,
  previous: RoutingCoverage | undefined,
  approved: Area[],
): { next: RoutingCoverage; added: RoutingCoverage } {
  const added: RoutingCoverage = { zipCoverage: [], coverageLocations: [] };
  if (!approved.length && !previous?.coverageLocations.length && !previous?.zipCoverage.length) {
    return { next: current, added };
  }
  const priorPairs = new Map(previous?.coverageLocations.map(area => [area.label, new Set(area.zipCodes)]));
  const locations = current.coverageLocations.flatMap(({ label, zipCodes }) => {
    const contributed = priorPairs.get(label);
    const remaining = zipCodes.filter(zip => !contributed?.has(zip));
    return contributed && !remaining.length ? [] : [{ label, zipCodes: remaining }];
  });
  // A ZIP added manually under a different label now has its own reason to stay.
  const manual = new Set(locations.flatMap(area => area.zipCodes));
  const oldZips = new Set(previous?.zipCoverage);
  const zips = new Set(current.zipCoverage.filter(zip => !oldZips.has(zip) || manual.has(zip)));
  const byArea = new Map(locations.map(area => [areaKey(area), area]));
  const addedPairs = new Map<string, string[]>();

  function append(area: Area) {
    const key = areaKey(area);
    let target = byArea.get(key);
    if (!target) {
      target = { label: area.label, zipCodes: [] };
      locations.push(target);
      byArea.set(key, target);
    }
    for (const zip of area.zipCodes) {
      if (!zips.has(zip)) {
        zips.add(zip);
        if (!manual.has(zip)) added.zipCoverage.push(zip);
      }
      if (target.zipCodes.includes(zip)) continue;
      target.zipCodes.push(zip);
      const codes = addedPairs.get(target.label) ?? [];
      codes.push(zip);
      addedPairs.set(target.label, codes);
    }
  }
  for (const area of approved) append(area);

  // Both profile editors use only the labelled rows once there is at least one.
  // Keep older ZIP-only entries visible and reversible without guessing a city.
  if (approved.length) {
    const displayed = new Set(locations.flatMap(area => area.zipCodes));
    for (const zip of zips) {
      if (!displayed.has(zip) && /^\d{5}$/.test(zip)) append({ label: zip, zipCodes: [zip] });
    }
  }
  added.coverageLocations = Array.from(addedPairs, ([label, zipCodes]) => ({ label, zipCodes }));
  return { next: { zipCoverage: [...zips], coverageLocations: locations }, added };
}

/** Hold the same transaction as the profile version check. Touch only this agent's ZIP links. */
export async function applyRoutingCoverage(
  agentId: Types.ObjectId,
  current: RoutingCoverage,
  next: RoutingCoverage,
  session: ClientSession,
) {
  if (isDeepStrictEqual(current, next)) return;
  await Agent.updateOne({ _id: agentId }, { $set: next }, { session, timestamps: false });
  const before = new Set(current.zipCoverage);
  const after = new Set(next.zipCoverage);
  const removed = current.zipCoverage.filter(zip => !after.has(zip));
  const added = next.zipCoverage.filter(zip => !before.has(zip));
  if (removed.length) {
    await Zip.updateMany({ code: { $in: removed }, agents: agentId }, { $pull: { agents: agentId } }, { session });
  }
  if (added.length) {
    await Zip.bulkWrite(added.map(code => {
      const place = lookup(code);
      return { updateOne: {
        filter: { code },
        update: {
          $setOnInsert: { code, city: place?.city ?? '', state: place?.state ?? '' },
          $addToSet: { agents: agentId },
        },
        upsert: true,
      } };
    }), { session });
  }
}
