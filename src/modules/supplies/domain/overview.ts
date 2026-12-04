// Períodos e agrupamentos da visão geral.
import { zonedDateParts, zonedMidnight } from "@/lib/time-zone";

export const PERIOD_DAYS = [30, 90, 365] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];
export const DEFAULT_PERIOD_DAYS: PeriodDays = 90;
export const MONTHS = 12;

export function parsePeriodDays(value: string | string[] | undefined): PeriodDays {
  return PERIOD_DAYS.find((d) => String(d) === value) ?? DEFAULT_PERIOD_DAYS;
}

export function monthKey(instant: Date) {
  const { year, month } = zonedDateParts(instant);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Os últimos 12 meses, do mais antigo ao atual, e o instante em que o primeiro começa. */
export function lastMonths(now: Date) {
  const { year, month } = zonedDateParts(now);
  const parts = Array.from({ length: MONTHS }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - (MONTHS - 1 - i), 1));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: 1 };
  });
  return { keys: parts.map((p) => `${p.year}-${String(p.month).padStart(2, "0")}`), since: zonedMidnight(parts[0]) };
}
