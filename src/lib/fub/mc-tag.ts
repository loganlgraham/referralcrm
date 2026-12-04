const mcAcronym = /^[A-Z][a-z]{1,39}[A-Z][a-z]?$/;

/** Read the original MC acronym without applying consultant aliases or marketing attribution. */
export function extractFubMcTag(fields: Readonly<Record<string, string>>): string | null {
  // Match intake parsing: a nonempty explicit MC field takes precedence over Source.
  for (const label of ['mc', 'source']) {
    const values = new Set(
      Object.entries(fields)
        .filter(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === label)
        .map(([, value]) => value.trim())
        .filter(Boolean),
    );
    if (values.size === 0) continue;
    if (values.size !== 1) return null;
    const value = values.values().next().value;
    return value && mcAcronym.test(value) ? value : null;
  }
  return null;
}
