// Cálculos dos indicadores de "Foi útil?" (sem banco).
export const MIN_VOTES_FOR_RANKING = 3;
export const LOW_HELPFUL_PERCENT = 50;

export type RatingCount = { helpful: number; notHelpful: number };

export const totalVotes = (c: RatingCount) => c.helpful + c.notHelpful;

/** Percentual de "útil" arredondado; null sem votos. */
export function helpfulPercent(c: RatingCount): number | null {
  const total = totalVotes(c);
  return total === 0 ? null : Math.round((c.helpful / total) * 100);
}

/** Pouco útil: votos suficientes e menos da metade achou útil. */
export function needsAttention(c: RatingCount): boolean {
  const percent = helpfulPercent(c);
  return totalVotes(c) >= MIN_VOTES_FOR_RANKING && percent !== null && percent < LOW_HELPFUL_PERCENT;
}
