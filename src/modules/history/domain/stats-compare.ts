// Comparação entre dois períodos das estatísticas históricas.
// Sem dados no período de comparação, não há comparação (nunca um percentual inventado).
import { compare, type Comparison } from "@/modules/dashboard/domain/comparison";

export type PeriodTotals = {
  registered: number;
  concluded: number;
  cancelled: number;
  reopened: number;
  avgResolutionMinutes: number | null;
  onTimePercent: number | null;
  byCategory: { name: string; registered: number }[];
};

export type ComparisonResult = {
  /** false = o período de comparação não tem PRs registrados nem concluídos. */
  sufficient: boolean;
  registered: Comparison;
  concluded: Comparison;
  cancelled: Comparison;
  reopened: Comparison;
  /** Tempo médio: null quando algum dos períodos não tem conclusões. */
  avgResolution: Comparison | null;
  /** Diferença em pontos percentuais do % no prazo (null sem conclusões em algum período). */
  onTimePoints: { current: number; previous: number; delta: number } | null;
  categories: { name: string; current: number; previous: number; delta: number }[];
};

export function comparePeriods(current: PeriodTotals, previous: PeriodTotals): ComparisonResult {
  const sufficient = previous.registered + previous.concluded > 0;
  const base = (value: number) => (sufficient ? value : null);
  const names = new Set([...current.byCategory, ...previous.byCategory].map((c) => c.name));
  const countOf = (list: PeriodTotals["byCategory"], name: string) => list.find((c) => c.name === name)?.registered ?? 0;

  return {
    sufficient,
    registered: compare(current.registered, base(previous.registered)),
    concluded: compare(current.concluded, base(previous.concluded)),
    cancelled: compare(current.cancelled, base(previous.cancelled)),
    reopened: compare(current.reopened, base(previous.reopened)),
    avgResolution:
      current.avgResolutionMinutes !== null && previous.avgResolutionMinutes !== null
        ? compare(current.avgResolutionMinutes, previous.avgResolutionMinutes)
        : null,
    onTimePoints:
      current.onTimePercent !== null && previous.onTimePercent !== null
        ? { current: current.onTimePercent, previous: previous.onTimePercent, delta: current.onTimePercent - previous.onTimePercent }
        : null,
    categories: sufficient
      ? [...names]
          .map((name) => {
            const c = countOf(current.byCategory, name);
            const p = countOf(previous.byCategory, name);
            return { name, current: c, previous: p, delta: c - p };
          })
          .sort((a, b) => b.current - a.current || b.previous - a.previous || a.name.localeCompare(b.name))
      : [],
  };
}
