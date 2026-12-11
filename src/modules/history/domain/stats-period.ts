// Períodos da área de estatísticas do Histórico e janelas de comparação.
// Reaproveita o cálculo de períodos do Dashboard (dashboard/domain/period.ts)
// sem alterá-lo: 30 e 90 dias, este ano e personalizado vêm de lá; 6 e 12
// meses seguem a mesma regra dos "últimos N dias".
import { z } from "zod";
import { addZonedDays, parseIsoDate, startOfZonedDay, zonedDateParts, zonedMidnight } from "@/lib/time-zone";
import { formatDate } from "@/modules/dashboard/domain/format";
import { PeriodError, resolvePeriod, type TimeWindow } from "@/modules/dashboard/domain/period";

export const STATS_PERIODS = ["30d", "90d", "6m", "12m", "ano", "personalizado"] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];
export const STATS_PERIOD_LABEL: Record<StatsPeriod, string> = {
  "30d": "Últimos 30 dias",
  "90d": "Últimos 90 dias",
  "6m": "Últimos 6 meses",
  "12m": "Últimos 12 meses",
  ano: "Este ano",
  personalizado: "Personalizado",
};
const ROLLING_DAYS = { "6m": 182, "12m": 365 } as const;

/** Comparações prontas: período corrente x anterior, ou dois períodos escolhidos. */
export const COMPARISONS = ["mes", "trimestre", "ano", "personalizado"] as const;
export type ComparisonKey = (typeof COMPARISONS)[number];
export const COMPARISON_LABEL: Record<ComparisonKey, string> = {
  mes: "Este mês × mês anterior",
  trimestre: "Este trimestre × trimestre anterior",
  ano: "Este ano × ano anterior",
  personalizado: "Dois períodos escolhidos",
};

export type StatsFilters = {
  period: StatsPeriod;
  from?: string;
  to?: string;
  compare: ComparisonKey;
  /** Período A (atual) e B (base) da comparação personalizada. */
  aFrom?: string;
  aTo?: string;
  bFrom?: string;
  bTo?: string;
};

export const STATS_PARAM = {
  period: "periodo",
  from: "de",
  to: "ate",
  compare: "comparar",
  aFrom: "a_de",
  aTo: "a_ate",
  bFrom: "b_de",
  bTo: "b_ate",
} as const satisfies Record<keyof StatsFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;
const isoDate = z.string().refine((v) => parseIsoDate(v) !== null);
const FIELDS = {
  period: z.enum(STATS_PERIODS),
  from: isoDate,
  to: isoDate,
  compare: z.enum(COMPARISONS),
  aFrom: isoDate,
  aTo: isoDate,
  bFrom: isoDate,
  bTo: isoDate,
} as const;

export function parseStatsFilters(params: SearchParams): { filters: StatsFilters; ignored: string[] } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, schema] of Object.entries(FIELDS)) {
    const name = STATS_PARAM[key as keyof typeof STATS_PARAM];
    const raw = first(params[name]);
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(name);
  }
  return {
    filters: {
      ...(result as Partial<StatsFilters>),
      period: (result.period as StatsPeriod | undefined) ?? "12m",
      compare: (result.compare as ComparisonKey | undefined) ?? "mes",
    },
    ignored,
  };
}

export function statsFiltersToQuery(filters: Partial<StatsFilters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "period" && value === "12m") continue;
    if (key === "compare" && value === "mes") continue;
    params.set(STATS_PARAM[key as keyof typeof STATS_PARAM], String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export type LabeledWindow = TimeWindow & { label: string };

/** Período de análise. Datas personalizadas inválidas voltam para 12 meses, com o motivo. */
export function resolveStatsPeriod(filters: StatsFilters, now: Date): { window: LabeledWindow; error: string | null } {
  const todayStart = startOfZonedDay(now);
  const rolling = (days: number, label: string): LabeledWindow => ({
    start: addZonedDays(todayStart, -(days - 1)),
    end: now,
    label,
  });
  try {
    switch (filters.period) {
      case "30d":
      case "90d":
      case "ano": {
        const r = resolvePeriod({ periodo: filters.period }, now);
        return { window: { ...r.current, label: STATS_PERIOD_LABEL[filters.period] }, error: null };
      }
      case "6m":
      case "12m":
        return { window: rolling(ROLLING_DAYS[filters.period], STATS_PERIOD_LABEL[filters.period]), error: null };
      case "personalizado": {
        if (!filters.from || !filters.to) throw new PeriodError("Informe as duas datas do período personalizado.");
        const r = resolvePeriod({ periodo: "personalizado", de: filters.from, ate: filters.to }, now);
        return { window: { ...r.current, label: r.label }, error: null };
      }
    }
  } catch (e) {
    const message = e instanceof PeriodError ? e.message : "Período inválido.";
    return { window: rolling(ROLLING_DAYS["12m"], STATS_PERIOD_LABEL["12m"]), error: `${message} Exibindo os últimos 12 meses.` };
  }
}

/**
 * Janelas da comparação. Nas comparações prontas, o período corrente vai do
 * início do mês/trimestre/ano até agora, e o anterior tem o MESMO tempo
 * decorrido a partir do seu início (comparação justa com o período em curso).
 */
export function resolveComparison(
  filters: StatsFilters,
  now: Date,
): { current: LabeledWindow; previous: LabeledWindow; error: string | null } {
  const { year, month } = zonedDateParts(now);
  const sameElapsed = (currentStart: Date, previousStart: Date, label: (s: Date, e: Date) => string) => {
    const elapsed = now.getTime() - currentStart.getTime();
    const previousEnd = new Date(previousStart.getTime() + elapsed);
    return {
      current: { start: currentStart, end: now, label: label(currentStart, now) },
      previous: { start: previousStart, end: previousEnd, label: label(previousStart, previousEnd) },
      error: null,
    };
  };
  const range = (s: Date, e: Date) => `${formatDate(s)} a ${formatDate(new Date(e.getTime() - 1))}`;

  if (filters.compare === "mes") {
    const start = zonedMidnight({ year, month, day: 1 });
    const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
    return sameElapsed(start, zonedMidnight({ ...prev, day: 1 }), range);
  }
  if (filters.compare === "trimestre") {
    const qMonth = Math.floor((month - 1) / 3) * 3 + 1;
    const start = zonedMidnight({ year, month: qMonth, day: 1 });
    const prev = qMonth === 1 ? { year: year - 1, month: 10 } : { year, month: qMonth - 3 };
    return sameElapsed(start, zonedMidnight({ ...prev, day: 1 }), range);
  }
  if (filters.compare === "ano") {
    return sameElapsed(zonedMidnight({ year, month: 1, day: 1 }), zonedMidnight({ year: year - 1, month: 1, day: 1 }), range);
  }
  // Personalizado: dois períodos de dias inteiros, escolhidos livremente.
  try {
    if (!filters.aFrom || !filters.aTo || !filters.bFrom || !filters.bTo) {
      throw new PeriodError("Informe as datas dos dois períodos.");
    }
    const a = resolvePeriod({ periodo: "personalizado", de: filters.aFrom, ate: filters.aTo }, now);
    const b = resolvePeriod({ periodo: "personalizado", de: filters.bFrom, ate: filters.bTo }, now);
    return {
      current: { ...a.current, label: a.label },
      previous: { ...b.current, label: b.label },
      error: null,
    };
  } catch (e) {
    const fallback = resolveComparison({ ...filters, compare: "mes" }, now);
    const message = e instanceof PeriodError ? e.message : "Períodos inválidos.";
    return { ...fallback, error: `${message} Exibindo este mês × mês anterior.` };
  }
}

/** Meses (AAAA-MM, fuso do sistema) de uma janela, do primeiro ao último, sem lacunas. */
export function monthsOf(window: TimeWindow): string[] {
  const first = zonedDateParts(window.start);
  const last = zonedDateParts(new Date(window.end.getTime() - 1));
  const out: string[] = [];
  let y = first.year;
  let m = first.month;
  while (y < last.year || (y === last.year && m <= last.month)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
