// Dias úteis e horário de expediente.
// Expediente: segunda a sexta, das 7h às 15h (horário de Cuiabá). Sábado, domingo e feriados nacionais
// não contam. Os prazos dos PRs (domain/sla.ts) andam só dentro do expediente.
import { APP_TIME_ZONE, zonedDateParts, zonedMidnight } from "./time-zone";

export const WORK_START_HOUR = 7;
export const WORK_END_HOUR = 15;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Feriados fixos (mês-dia) que valem para o país todo. */
const FIXED_HOLIDAYS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];

/**
 * Datas "AAAA-MM-DD" extras sem expediente, como feriado municipal ou estadual. Vazio de propósito:
 * quem decide quais valem é o dono do sistema. Exemplo: "2027-04-08".
 */
export const EXTRA_NON_WORKING_DATES: readonly string[] = [];

type DateParts = { year: number; month: number; day: number };

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = ({ year, month, day }: DateParts) => `${year}-${pad(month)}-${pad(day)}`;

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): DateParts {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

function addCalendarDays({ year, month, day }: DateParts, days: number): DateParts {
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Dia da semana de uma data do calendário: 0 = domingo … 6 = sábado. */
function weekdayOf({ year, month, day }: DateParts): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Feriado nacional (fixo ou Sexta-feira Santa) ou data extra cadastrada. */
export function isHoliday(date: DateParts): boolean {
  if (FIXED_HOLIDAYS.includes(`${pad(date.month)}-${pad(date.day)}`)) return true;
  if (EXTRA_NON_WORKING_DATES.includes(isoOf(date))) return true;
  return isoOf(date) === isoOf(addCalendarDays(easterSunday(date.year), -2));
}

/** Dia útil: segunda a sexta e que não seja feriado. */
export function isBusinessDay(date: DateParts): boolean {
  const weekday = weekdayOf(date);
  return weekday >= 1 && weekday <= 5 && !isHoliday(date);
}

/** Início e fim do expediente de um dia (instantes). Cuiabá não tem horário de verão. */
function workWindow(date: DateParts, timeZone: string): { start: Date; end: Date } {
  const midnight = zonedMidnight(date, timeZone).getTime();
  return { start: new Date(midnight + WORK_START_HOUR * HOUR), end: new Date(midnight + WORK_END_HOUR * HOUR) };
}

/** Minutos de trabalho em um dia útil. */
export const WORK_DAY_MINUTES = (WORK_END_HOUR - WORK_START_HOUR) * 60;

/**
 * Soma minutos de EXPEDIENTE a um instante. Antes das 7h ou depois das 15h, em fim de semana ou feriado,
 * a contagem começa na próxima abertura do expediente. Terminar às 15h em ponto fica às 15h.
 */
export function addBusinessMinutes(from: Date, minutes: number, timeZone = APP_TIME_ZONE): Date {
  if (!Number.isFinite(minutes) || minutes < 0) throw new RangeError("Minutos de expediente inválidos.");
  let remaining = Math.round(minutes);
  let day = zonedDateParts(from, timeZone);
  let cursor = from.getTime();

  // Limite de segurança: ~20 anos de dias úteis. Evita laço infinito com valores absurdos.
  for (let guard = 0; guard < 8000; guard++) {
    if (isBusinessDay(day)) {
      const { start, end } = workWindow(day, timeZone);
      const begin = Math.max(cursor, start.getTime());
      if (begin < end.getTime() || (begin === end.getTime() && remaining === 0 && cursor <= end.getTime())) {
        const available = Math.max(0, (end.getTime() - begin) / MINUTE);
        if (remaining <= available) return new Date(begin + remaining * MINUTE);
        remaining -= available;
      }
    }
    day = addCalendarDays(day, 1);
    cursor = zonedMidnight(day, timeZone).getTime();
  }
  throw new RangeError("Prazo além do limite de cálculo.");
}

/** Minutos de expediente entre dois instantes (0 se "to" não for depois de "from"). */
export function businessMinutesBetween(from: Date, to: Date, timeZone = APP_TIME_ZONE): number {
  if (to.getTime() <= from.getTime()) return 0;
  let total = 0;
  let day = zonedDateParts(from, timeZone);
  const last = zonedDateParts(to, timeZone);
  for (let guard = 0; guard < 8000; guard++) {
    if (isBusinessDay(day)) {
      const { start, end } = workWindow(day, timeZone);
      const a = Math.max(from.getTime(), start.getTime());
      const b = Math.min(to.getTime(), end.getTime());
      if (b > a) total += (b - a) / MINUTE;
    }
    if (isoOf(day) === isoOf(last)) break;
    day = addCalendarDays(day, 1);
  }
  return Math.floor(total);
}
