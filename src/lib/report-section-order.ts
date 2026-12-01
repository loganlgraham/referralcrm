/** Move one section to its final zero-based position without changing the original list. */
export function moveReportSection<T extends string>(sections: readonly T[], section: T, targetIndex: number): T[] {
  if (!sections.includes(section) || !Number.isFinite(targetIndex)) return [...sections];
  const remaining = sections.filter((item) => item !== section);
  const index = Math.max(0, Math.min(remaining.length, Math.trunc(targetIndex)));
  return [...remaining.slice(0, index), section, ...remaining.slice(index)];
}
