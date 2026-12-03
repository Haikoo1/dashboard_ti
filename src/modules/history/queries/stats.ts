// Estatísticas históricas de um período (somente leitura).
//
// Reaproveita as regras do Dashboard, sem alterá-las: "concluído no período"
// (conclusionsCte, via getConclusionRows), tempo de resolução e "no prazo"
// (summarizeResolution / isOnTime), em tempo corrido.
import type { PrismaClient } from "@/generated/prisma/client";
import { elapsedTime } from "@/modules/dashboard/domain/duration";
import type { TimeWindow } from "@/modules/dashboard/domain/period";
import { isOnTime, summarizeResolution } from "@/modules/dashboard/domain/summaries";
import { getConclusionRows } from "@/modules/dashboard/queries/performance";
import { groupRecurring, monthOf } from "../domain/recurrence";
import { monthsOf } from "../domain/stats-period";

type Db = PrismaClient;

export type MonthPoint = {
  month: string;
  registered: number;
  concluded: number;
  cancelled: number;
  reopened: number;
  /** % das conclusões do mês dentro do prazo (null sem conclusões). */
  onTimePercent: number | null;
};

export type CategoryStats = {
  name: string;
  registered: number;
  concluded: number;
  avgResolutionMinutes: number | null;
  onTimePercent: number | null;
};

export type HistoryStats = {
  window: TimeWindow;
  registered: number;
  concluded: number;
  cancelled: number;
  /** PRs reabertos ao menos uma vez no período. */
  reopened: number;
  avgResolutionMinutes: number | null;
  onTimePercent: number | null;
  onTime: number;
  late: number;
  /** Média de trocas/remoções de responsável por PR aberto no período. */
  avgAssigneeChanges: number | null;
  byCategory: CategoryStats[];
  bySector: { name: string; registered: number }[];
  byPriority: { name: string; color: string; level: number; registered: number }[];
  topTechnicians: { name: string; concluded: number; avgResolutionMinutes: number | null; onTimePercent: number | null }[];
  topRecurring: { label: string; count: number }[];
  monthly: MonthPoint[];
};

export async function getHistoryStats(db: Db, window: TimeWindow): Promise<HistoryStats> {
  const range = { gte: window.start, lt: window.end };
  const [opened, conclusions, cancels, reopens, changes] = await Promise.all([
    db.ticket.findMany({
      where: { openedAt: range },
      select: {
        id: true,
        number: true,
        title: true,
        openedAt: true,
        category: { select: { name: true } },
        sector: { select: { name: true } },
        priority: { select: { name: true, color: true, level: true } },
      },
    }),
    getConclusionRows(db, window),
    db.ticketEvent.findMany({
      where: { type: "STATUS_ALTERADO", toStatus: "CANCELADO", createdAt: range },
      select: { ticketId: true, createdAt: true },
    }),
    db.ticketEvent.findMany({
      where: { type: "STATUS_ALTERADO", fromStatus: "CONCLUIDO", createdAt: range },
      select: { ticketId: true, createdAt: true },
    }),
    // Trocas e remoções de responsável (havia um responsável antes) dos PRs abertos no período.
    db.ticketEvent.count({
      where: { type: "ATRIBUIDO", fromAssigneeId: { not: null }, ticket: { openedAt: range } },
    }),
  ]);

  const summary = summarizeResolution(conclusions, elapsedTime);
  const tickets = opened.map((t) => ({
    id: t.id,
    number: t.number,
    title: t.title,
    openedAt: t.openedAt,
    sectorName: t.sector.name,
    categoryName: t.category.name,
    month: monthOf(t.openedAt),
  }));

  // Séries mensais (todos os meses do período, inclusive os vazios).
  const monthly = new Map<string, MonthPoint & { onTime: number }>(
    monthsOf(window).map((m) => [m, { month: m, registered: 0, concluded: 0, cancelled: 0, reopened: 0, onTimePercent: null, onTime: 0 }]),
  );
  const bump = (month: string, key: "registered" | "concluded" | "cancelled" | "reopened") => {
    const point = monthly.get(month);
    if (point) point[key] += 1;
  };
  for (const t of tickets) bump(t.month, "registered");
  for (const c of conclusions) {
    const month = monthOf(c.concludedAt);
    bump(month, "concluded");
    if (isOnTime(c)) monthly.get(month)!.onTime += 1;
  }
  for (const e of cancels) bump(monthOf(e.createdAt), "cancelled");
  for (const e of reopens) bump(monthOf(e.createdAt), "reopened");

  // Distribuições dos PRs abertos no período.
  const count = <K extends string>(keyOf: (t: (typeof opened)[number]) => K) => {
    const map = new Map<K, number>();
    for (const t of opened) map.set(keyOf(t), (map.get(keyOf(t)) ?? 0) + 1);
    return map;
  };
  const categoryCount = count((t) => t.category.name);
  const priorities = new Map(opened.map((t) => [t.priority.name, t.priority]));
  const byCategoryResolution = new Map(summary.byCategory.map((g) => [g.name, g]));
  const categoryNames = new Set([...categoryCount.keys(), ...byCategoryResolution.keys()]);

  return {
    window,
    registered: opened.length,
    concluded: conclusions.length,
    cancelled: new Set(cancels.map((e) => e.ticketId)).size,
    reopened: new Set(reopens.map((e) => e.ticketId)).size,
    avgResolutionMinutes: round(summary.avgResolutionMinutes),
    onTimePercent: summary.onTimePercent,
    onTime: summary.onTime,
    late: summary.late,
    avgAssigneeChanges: opened.length === 0 ? null : changes / opened.length,
    byCategory: [...categoryNames]
      .map((name) => {
        const r = byCategoryResolution.get(name);
        return {
          name,
          registered: categoryCount.get(name) ?? 0,
          concluded: r?.count ?? 0,
          avgResolutionMinutes: round(r?.avgMinutes ?? null),
          onTimePercent: r && r.count > 0 ? (r.onTime / r.count) * 100 : null,
        };
      })
      .sort((a, b) => b.registered - a.registered || b.concluded - a.concluded || a.name.localeCompare(b.name)),
    bySector: [...count((t) => t.sector.name)]
      .map(([name, registered]) => ({ name, registered }))
      .sort((a, b) => b.registered - a.registered || a.name.localeCompare(b.name)),
    byPriority: [...count((t) => t.priority.name)]
      .map(([name, registered]) => ({ ...priorities.get(name)!, registered }))
      .sort((a, b) => a.level - b.level),
    topTechnicians: summary.byAssignee
      .filter((g) => g.id !== null)
      .map((g) => ({
        name: g.name,
        concluded: g.count,
        avgResolutionMinutes: round(g.avgMinutes),
        onTimePercent: g.count > 0 ? (g.onTime / g.count) * 100 : null,
      }))
      .sort((a, b) => b.concluded - a.concluded || a.name.localeCompare(b.name))
      .slice(0, 5),
    topRecurring: groupRecurring(tickets, 3)
      .slice(0, 5)
      .map((g) => ({ label: g.label, count: g.count })),
    monthly: [...monthly.values()].map(({ onTime, ...p }) => ({
      ...p,
      onTimePercent: p.concluded > 0 ? (onTime / p.concluded) * 100 : null,
    })),
  };
}

function round(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}
