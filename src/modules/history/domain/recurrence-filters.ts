// Filtros da análise de problemas recorrentes, lidos do endereço.
// Ex.: /historico/recorrentes?periodo=6m&categoria=3&minimo=5
import { z } from "zod";
import { addZonedDays, parseIsoDate, startOfZonedDay, zonedMidnight } from "@/lib/time-zone";

export const RECURRENCE_PERIODS = ["3m", "6m", "12m", "tudo"] as const;
export type RecurrencePeriod = (typeof RECURRENCE_PERIODS)[number];
export const RECURRENCE_PERIOD_LABEL: Record<RecurrencePeriod, string> = {
  "3m": "Últimos 3 meses",
  "6m": "Últimos 6 meses",
  "12m": "Últimos 12 meses",
  tudo: "Todo o histórico",
};
const PERIOD_DAYS: Record<Exclude<RecurrencePeriod, "tudo">, number> = { "3m": 91, "6m": 182, "12m": 365 };

export const MIN_OCCURRENCES_DEFAULT = 3;

export type RecurrenceFilters = {
  /** Período pré-definido; ignorado quando há datas personalizadas. */
  period: RecurrencePeriod;
  from?: string;
  to?: string;
  categoryId?: number;
  sectorId?: number;
  /** Mínimo de ocorrências para um grupo aparecer (2 a 50). */
  min: number;
};

export const RECURRENCE_PARAM = {
  period: "periodo",
  from: "de",
  to: "ate",
  categoryId: "categoria",
  sectorId: "setor",
  min: "minimo",
} as const satisfies Record<keyof RecurrenceFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;
const isoDate = z.string().refine((v) => parseIsoDate(v) !== null);
const FIELDS = {
  period: z.enum(RECURRENCE_PERIODS),
  from: isoDate,
  to: isoDate,
  categoryId: z.coerce.number().int().positive(),
  sectorId: z.coerce.number().int().positive(),
  min: z.coerce.number().int().min(2).max(50),
} as const;

export function parseRecurrenceFilters(params: SearchParams): { filters: RecurrenceFilters; ignored: string[] } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, schema] of Object.entries(FIELDS)) {
    const name = RECURRENCE_PARAM[key as keyof typeof RECURRENCE_PARAM];
    const raw = first(params[name]);
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(name);
  }
  return {
    filters: {
      ...(result as Partial<RecurrenceFilters>),
      period: (result.period as RecurrencePeriod | undefined) ?? "12m",
      min: (result.min as number | undefined) ?? MIN_OCCURRENCES_DEFAULT,
    },
    ignored,
  };
}

export function recurrenceFiltersToQuery(filters: Partial<RecurrenceFilters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "period" && value === "12m") continue;
    if (key === "min" && value === MIN_OCCURRENCES_DEFAULT) continue;
    params.set(RECURRENCE_PARAM[key as keyof typeof RECURRENCE_PARAM], String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Janela de aberturas analisada: [início, fim). Datas personalizadas têm
 * prioridade (dias inteiros, horário de Brasília); senão, o período pré-definido
 * até agora. "tudo" não tem início.
 */
export function recurrenceWindow(filters: RecurrenceFilters, now: Date): { start: Date | null; end: Date; custom: boolean } {
  const from = filters.from ? parseIsoDate(filters.from) : null;
  const to = filters.to ? parseIsoDate(filters.to) : null;
  if (from || to) {
    return { start: from ? zonedMidnight(from) : null, end: to ? addZonedDays(zonedMidnight(to), 1) : now, custom: true };
  }
  if (filters.period === "tudo") return { start: null, end: now, custom: false };
  return { start: addZonedDays(startOfZonedDay(now), -(PERIOD_DAYS[filters.period] - 1)), end: now, custom: false };
}
