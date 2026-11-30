// Relatório de problemas recorrentes (somente leitura).
// Busca os PRs abertos no período (com limite explícito) e agrupa por títulos
// semelhantes com as regras determinísticas de domain/recurrence.ts.
import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { groupRecurring, monthOf, type RecurrenceGroup } from "../domain/recurrence";
import { recurrenceWindow, type RecurrenceFilters } from "../domain/recurrence-filters";

type Db = PrismaClient;

/** Máximo de PRs analisados de uma vez (os mais recentes do período). */
export const RECURRENCE_MAX_TICKETS = 5000;

export type ShareRow = { name: string; total: number; recurring: number };

export type RecurrenceReport = {
  window: { start: Date | null; end: Date; custom: boolean };
  /** PRs analisados (abertos no período, com os filtros). */
  analyzed: number;
  /** O período tinha mais PRs que o limite: só os mais recentes foram analisados. */
  limited: boolean;
  groups: RecurrenceGroup[];
  /** PRs que fazem parte de algum grupo recorrente. */
  recurringTickets: number;
  byCategory: ShareRow[];
  bySector: ShareRow[];
  /** PRs recorrentes por mês (AAAA-MM). */
  monthly: { month: string; total: number; recurring: number }[];
};

export async function getRecurrenceReport(db: Db, filters: RecurrenceFilters, now: Date): Promise<RecurrenceReport> {
  const window = recurrenceWindow(filters, now);
  const where: Prisma.TicketWhereInput = {
    openedAt: { ...(window.start && { gte: window.start }), lt: window.end },
    ...(filters.categoryId && { categoryId: filters.categoryId }),
    ...(filters.sectorId && { sectorId: filters.sectorId }),
  };
  const rows = await db.ticket.findMany({
    where,
    orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    take: RECURRENCE_MAX_TICKETS + 1,
    select: { id: true, number: true, title: true, openedAt: true, sector: { select: { name: true } }, category: { select: { name: true } } },
  });
  const limited = rows.length > RECURRENCE_MAX_TICKETS;
  const tickets = rows.slice(0, RECURRENCE_MAX_TICKETS).map((r) => ({
    id: r.id,
    number: r.number,
    title: r.title,
    openedAt: r.openedAt,
    sectorName: r.sector.name,
    categoryName: r.category.name,
    month: monthOf(r.openedAt),
  }));

  const groups = groupRecurring(tickets, filters.min);
  const recurringIds = new Set(groups.flatMap((g) => g.tickets.map((t) => t.id)));

  // Total e recorrentes por valor, numa única passada.
  const tally = (key: (t: (typeof tickets)[number]) => string) => {
    const map = new Map<string, { total: number; recurring: number }>();
    for (const t of tickets) {
      const row = map.get(key(t)) ?? { total: 0, recurring: 0 };
      row.total += 1;
      if (recurringIds.has(t.id)) row.recurring += 1;
      map.set(key(t), row);
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v }));
  };
  const share = (key: (t: (typeof tickets)[number]) => string): ShareRow[] =>
    tally(key).sort((a, b) => b.recurring - a.recurring || b.total - a.total || a.name.localeCompare(b.name));
  const months = tally((t) => t.month)
    .map(({ name, total, recurring }) => ({ month: name, total, recurring }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return {
    window,
    analyzed: tickets.length,
    limited,
    groups,
    recurringTickets: recurringIds.size,
    byCategory: share((t) => t.categoryName),
    bySector: share((t) => t.sectorName),
    monthly: months,
  };
}
