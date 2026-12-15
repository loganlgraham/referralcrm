export type RoutingMc = { id: string; name: string };

function nameParts(value: string) {
  return value.trim().replace(/\s+(?:jr|sr|ii|iii|iv)\.?$/i, '').replace(/^([^,]+),\s*([^,]+)$/, '$2 $1')
    .normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[.’'\-]/g, '').split(/\s+/).filter(Boolean);
}

// Use the full surname, never the first-name/last-initial shortcut used by
// the intake mailbox. Multiple plausible roster entries require admin review.
export function resolveRoutingMc(loanOfficer: string, mcs: readonly RoutingMc[]): RoutingMc | null {
  const parts = nameParts(loanOfficer);
  if (parts.length < 2 || parts[0].length < 2 || parts.at(-1)!.length < 2) return null;
  const alias = (first: string) => first === 'nebiyu' ? 'neb' : first === 'christopher' ? 'chris' : first;
  const matches = mcs.filter(mc => {
    const other = nameParts(mc.name);
    if (other.length < 2 || alias(parts[0]) !== alias(other[0]) || parts.at(-1) !== other.at(-1)) return false;
    const middle = parts.slice(1, -1);
    const rosterMiddle = other.slice(1, -1);
    if (middle.length && rosterMiddle.length) {
      return middle.length === rosterMiddle.length && middle.every((word, i) =>
        word === rosterMiddle[i] || ((word.length === 1 || rosterMiddle[i].length === 1) && word[0] === rosterMiddle[i][0]));
    }
    return middle.every(word => word.length === 1) && rosterMiddle.every(word => word.length === 1);
  });
  return matches.length === 1 ? matches[0] : null;
}
