/** Net Promoter Score, on a -100 to 100 scale. */
export function calculateNPS(scores: number[]): number | null {
  if (!scores.length) return null;
  const balance = scores.reduce(
    (sum, score) => sum + (score >= 9 ? 1 : score <= 6 ? -1 : 0),
    0,
  );
  return (100 * balance) / scores.length;
}

export function overallNps(
  client: number | null,
  partner: number | null,
): number | null {
  const result =
    client !== null && partner !== null
      ? 0.7 * client + 0.3 * partner
      : (client ?? partner);
  return result === null ? null : Number(result.toFixed(1));
}
