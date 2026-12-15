export type CoverageLocation = { label: string; zipCodes: string[] };

export function normalizeZipCode(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 5 ? digits.slice(0, 5) : null;
}

export function deriveZipCodes(locations: CoverageLocation[]): string[] {
  return [...new Set(locations.flatMap(location => location.zipCodes))];
}

export function mergeCoverageLocations(existing: CoverageLocation[], incoming: CoverageLocation[]): CoverageLocation[] {
  const areas = new Map<string, CoverageLocation>();
  for (const location of [...existing, ...incoming]) {
    const label = location?.label?.trim();
    if (!label || !Array.isArray(location.zipCodes)) continue;
    const zipCodes = location.zipCodes.map(normalizeZipCode).filter((zip): zip is string => Boolean(zip));
    if (!zipCodes.length) continue;
    const key = label.toLowerCase();
    const previous = areas.get(key);
    areas.set(key, {
      label: previous?.label ?? label,
      zipCodes: [...new Set([...(previous?.zipCodes ?? []), ...zipCodes])],
    });
  }
  return [...areas.values()];
}

/** Older profiles can contain individual ZIPs alongside named service areas. Keep both editable. */
export function initialCoverageLocations(locations?: CoverageLocation[], zipCodes?: string[]): CoverageLocation[] {
  const areas = mergeCoverageLocations([], locations ?? []);
  const known = new Set(deriveZipCodes(areas));
  const unlabelled: CoverageLocation[] = [];
  for (const value of zipCodes ?? []) {
    const zip = normalizeZipCode(value);
    if (!zip || known.has(zip)) continue;
    known.add(zip);
    unlabelled.push({ label: zip, zipCodes: [zip] });
  }
  return unlabelled.length ? mergeCoverageLocations(areas, unlabelled) : areas;
}
