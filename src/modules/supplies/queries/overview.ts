// Visão geral (somente leitura): tudo é calculado das instalações e movimentações registradas.
// Consumo é o que foi instalado, menos o que voltou ao estoque; instalação anulada não conta.
// As demais saídas aparecem à parte.
import type { PrismaClient } from "@/generated/prisma/client";
import type { StockMovementType } from "@/generated/prisma/enums";
import { BASE_DAYS, CONSUMPTION_DAYS, buildAlerts, type SupplyFacts } from "../domain/alerts";
import { MOVEMENT_TYPES } from "../domain/movements";
import { lastMonths, monthKey, type PeriodDays } from "../domain/overview";
import { stockSituation } from "../domain/stock";

const DAY = 86_400_000;
const ENTRIES: StockMovementType[] = ["ENTRADA_COMPRA", "ENTRADA_REPOSICAO"];
const OTHER_EXITS: StockMovementType[] = ["SAIDA_TRANSFERENCIA", "DEVOLUCAO_FORNECEDOR", "AJUSTE_SAIDA", "DESCARTE", "SAIDA_OUTRA"];

export type Ranked = { id: number; name: string; quantity: number };

/** O que voltou ao estoque quando o item de uma instalação foi retirado. */
const RETURNED = { movements: { where: { type: "DEVOLUCAO_ESTOQUE" as const, reversedBy: null }, select: { quantity: true } } };
const netUnits = (i: { quantity: number; movements: { quantity: number }[] }) => i.quantity - i.movements.reduce((sum, m) => sum + m.quantity, 0);

export async function getSupplyOverview(db: PrismaClient, now: Date, days: PeriodDays) {
  const ago = (n: number) => new Date(now.getTime() - n * DAY);
  const months = lastMonths(now);
  const oldest = new Date(Math.min(months.since.getTime(), ago(Math.max(days, CONSUMPTION_DAYS + BASE_DAYS)).getTime()));
  const recentCut = ago(CONSUMPTION_DAYS);

  const [supplies, installations, movements, old] = await Promise.all([
    db.tonerModel.findMany({
      where: { excludedAt: null },
      include: {
        manufacturer: true,
        stock: true,
        _count: { select: { printers: { where: { active: true } }, installations: { where: { removedAt: null, voidedAt: null } } } },
      },
    }),
    db.supplyInstallation.findMany({
      where: { voidedAt: null, installedAt: { gte: oldest, lte: now } },
      select: {
        supplyId: true,
        quantity: true,
        installedAt: true,
        sector: { select: { id: true, name: true } },
        printer: { select: { id: true, name: true } },
        ...RETURNED,
      },
    }),
    db.stockMovement.findMany({
      where: { createdAt: { gte: oldest, lte: now } },
      select: { supplyId: true, type: true, quantity: true, createdAt: true, reversedBy: { select: { id: true } } },
    }),
    db.stockMovement.groupBy({ by: ["supplyId"], where: { createdAt: { lte: recentCut } } }),
  ]);

  const used = installations.map((i) => ({ ...i, consumed: netUnits(i) }));
  // Lançamento estornado e o próprio estorno se anulam: nenhum dos dois entra nas somas.
  const effective = movements.filter((m) => m.type !== "ESTORNO" && !m.reversedBy);
  const total = (list: { quantity: number }[]) => list.reduce((sum, i) => sum + i.quantity, 0);

  const withHistory = new Set(old.map((o) => o.supplyId));
  const facts: SupplyFacts[] = supplies.map((s) => {
    const mine = used.filter((i) => i.supplyId === s.id);
    const consumed = (from: Date, to: Date) => mine.filter((i) => i.installedAt > from && i.installedAt <= to).reduce((sum, i) => sum + i.consumed, 0);
    const previous = consumed(ago(CONSUMPTION_DAYS + BASE_DAYS), recentCut);
    return {
      supplyId: s.id,
      active: s.active,
      quantity: s.stock?.quantity ?? 0,
      minimum: s.stock?.minimum ?? 0,
      compatibleModels: s._count.printers,
      installedUnits: s._count.installations,
      recent: consumed(recentCut, now),
      previous,
      hasHistory: previous > 0 || withHistory.has(s.id),
      movements: movements.filter((m) => m.supplyId === s.id && m.type !== "SALDO_INICIAL" && m.createdAt > recentCut).length,
    };
  });

  const label = new Map(supplies.map((s) => [s.id, `${s.manufacturer.name} ${s.code}`]));
  const active = facts.filter((f) => f.active);
  const inPeriod = used.filter((i) => i.installedAt > ago(days) && i.consumed > 0);

  const rank = (of: (i: (typeof inPeriod)[number]) => { id: number; name: string }): Ranked[] => {
    const groups = new Map<number, Ranked>();
    for (const item of inPeriod) {
      const { id, name } = of(item);
      const group = groups.get(id) ?? { id, name, quantity: 0 };
      group.quantity += item.consumed;
      groups.set(id, group);
    }
    return [...groups.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, "pt-BR"));
  };

  return {
    total: supplies.length,
    counts: {
      active: active.length,
      units: total(active),
      zero: active.filter((f) => stockSituation(f) === "SEM_ESTOQUE").length,
      low: active.filter((f) => stockSituation(f) === "BAIXO").length,
      consumed30: facts.reduce((sum, f) => sum + f.recent, 0),
      installations30: used.filter((i) => i.installedAt > recentCut).length,
    },
    alerts: buildAlerts(facts).map((a) => ({ ...a, supply: label.get(a.supplyId)! })),
    monthly: months.keys.map((month) => ({
      month,
      entries: total(effective.filter((m) => ENTRIES.includes(m.type) && monthKey(m.createdAt) === month)),
      consumed: used.filter((i) => monthKey(i.installedAt) === month).reduce((sum, i) => sum + i.consumed, 0),
    })),
    period: {
      days,
      consumed: inPeriod.reduce((sum, i) => sum + i.consumed, 0),
      bySupply: rank((i) => ({ id: i.supplyId, name: label.get(i.supplyId)! })),
      bySector: rank((i) => i.sector),
      byPrinter: rank((i) => i.printer),
      otherExits: MOVEMENT_TYPES.filter((type) => OTHER_EXITS.includes(type))
        .map((type) => ({ type, quantity: total(effective.filter((m) => m.type === type && m.createdAt > ago(days))) }))
        .filter((e) => e.quantity > 0),
    },
  };
}

/** Consumo de uma impressora nos últimos 12 meses e o intervalo médio entre trocas de cada suprimento. */
export async function getPrinterConsumption(db: PrismaClient, printerId: number, now: Date) {
  const installations = await db.supplyInstallation.findMany({
    where: { printerId, voidedAt: null, installedAt: { lte: now } },
    orderBy: { installedAt: "asc" },
    select: { installedAt: true, quantity: true, supply: { select: { id: true, code: true, manufacturer: { select: { name: true } } } }, ...RETURNED },
  });
  const since = new Date(now.getTime() - 365 * DAY);
  const groups = new Map<number, { name: string; quantity: number; dates: number[] }>();
  for (const i of installations) {
    const group = groups.get(i.supply.id) ?? { name: `${i.supply.manufacturer.name} ${i.supply.code}`, quantity: 0, dates: [] };
    if (i.installedAt > since) group.quantity += netUnits(i);
    group.dates.push(i.installedAt.getTime());
    groups.set(i.supply.id, group);
  }
  return [...groups]
    .map(([id, { name, quantity, dates }]) => ({
      id,
      name,
      quantity,
      /** Sem contador de páginas, é o que dá para medir de rendimento. */
      intervalDays: dates.length < 2 ? null : Math.round((dates.at(-1)! - dates[0]) / (dates.length - 1) / DAY),
    }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, "pt-BR"));
}
