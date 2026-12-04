// Histórico de movimentações (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { addZonedDays, parseIsoDate, zonedMidnight } from "@/lib/time-zone";
import { MOVEMENT_PAGE_SIZE, type MovementFilters } from "../domain/movement-filters";

const include = {
  supply: { select: { id: true, name: true, code: true, manufacturer: { select: { name: true } } } },
  actor: { select: { name: true } },
  printer: { select: { id: true, name: true } },
  sector: { select: { name: true } },
  ticket: { select: { number: true } },
  reversedBy: { select: { id: true } },
} satisfies Prisma.StockMovementInclude;

export type MovementRow = Prisma.StockMovementGetPayload<{ include: typeof include }>;

const ORDER: Record<MovementFilters["order"], Prisma.StockMovementOrderByWithRelationInput[]> = {
  recentes: [{ createdAt: "desc" }, { id: "desc" }],
  antigas: [{ createdAt: "asc" }, { id: "asc" }],
  quantidade: [{ quantity: "desc" }, { id: "desc" }],
};

function movementWhere(f: MovementFilters): Prisma.StockMovementWhereInput {
  const contains = { contains: f.q, mode: "insensitive" as const };
  const from = f.from ? parseIsoDate(f.from) : null;
  const to = f.to ? parseIsoDate(f.to) : null;
  return {
    ...(f.supplyId && { supplyId: f.supplyId }),
    ...(f.type && { type: f.type }),
    ...(f.actorId && { actorId: f.actorId }),
    ...(f.printerId && { printerId: f.printerId }),
    ...(f.sectorId && { sectorId: f.sectorId }),
    ...(f.ticket && { ticket: { number: f.ticket } }),
    ...((from || to) && { createdAt: { ...(from && { gte: zonedMidnight(from) }), ...(to && { lt: addZonedDays(zonedMidnight(to), 1) }) } }),
    ...(f.q && {
      OR: [{ supply: { name: contains } }, { supply: { code: contains } }, { supply: { manufacturer: { name: contains } } }, { reason: contains }, { notes: contains }, { destination: contains }],
    }),
  };
}

export async function listMovements(db: PrismaClient, filters: MovementFilters, pageSize = MOVEMENT_PAGE_SIZE) {
  const where = movementWhere(filters);
  const total = await db.stockMovement.count({ where });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, pages);
  const items = await db.stockMovement.findMany({ where, orderBy: ORDER[filters.order], skip: (page - 1) * pageSize, take: pageSize, include });
  return { items, total, page, pages };
}

/** Opções dos filtros: só o que aparece em alguma movimentação. */
export async function getMovementFilterChoices(db: PrismaClient) {
  const used = { stockMovements: { some: {} } };
  const byName = { orderBy: { name: "asc" as const }, select: { id: true, name: true } };
  const [supplies, actors, printers, sectors] = await Promise.all([
    db.tonerModel.findMany({ where: { movements: { some: {} } }, ...byName }),
    db.user.findMany({ where: used, ...byName }),
    db.printer.findMany({ where: used, ...byName }),
    db.sector.findMany({ where: used, ...byName }),
  ]);
  return { supplies, actors, printers, sectors };
}
export type MovementFilterChoices = Awaited<ReturnType<typeof getMovementFilterChoices>>;

/** Suprimentos que podem receber movimentação, com o saldo atual. */
export async function getMovementSupplyChoices(db: PrismaClient) {
  return db.tonerModel.findMany({
    where: { OR: [{ active: true }, { stock: { quantity: { gt: 0 } } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, active: true, manufacturer: { select: { name: true } }, stock: { select: { quantity: true, unit: true } } },
  });
}
export type MovementSupplyChoices = Awaited<ReturnType<typeof getMovementSupplyChoices>>;
