// Consultas do estoque (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { SUPPLY_PAGE_SIZE } from "../domain/list-filters";
import type { StockSituation } from "../domain/stock";
import type { StockListFilters } from "../domain/stock-filters";

/** As mesmas regras de `stockSituation`, escritas como condição do banco. */
function situationWhere(db: PrismaClient, situation: StockSituation): Prisma.SupplyStockWhereInput {
  const { minimum } = db.supplyStock.fields;
  if (situation === "INATIVO") return { supply: { active: false, excludedAt: null } };
  const quantity: Prisma.SupplyStockWhereInput =
    situation === "SEM_ESTOQUE" ? { quantity: 0 } : situation === "BAIXO" ? { quantity: { gt: 0, lte: minimum } } : { quantity: { gt: 0 }, AND: { quantity: { gt: minimum } } };
  return { ...quantity, supply: { active: true } };
}

const BY_FILTER = { disponivel: "DISPONIVEL", baixo: "BAIXO", sem: "SEM_ESTOQUE", inativo: "INATIVO" } as const;

export async function listStock(db: PrismaClient, filters: StockListFilters) {
  const contains = { contains: filters.q, mode: "insensitive" as const };
  const supply: Prisma.TonerModelWhereInput = {
    excludedAt: null,
    ...(filters.type && { type: filters.type }),
    ...(filters.manufacturerId && { manufacturerId: filters.manufacturerId }),
    ...(filters.q && { OR: [{ name: contains }, { code: contains }, { manufacturer: { name: contains } }] }),
  };
  const where: Prisma.SupplyStockWhereInput = {
    AND: [{ supply }, filters.situation ? situationWhere(db, BY_FILTER[filters.situation]) : { supply: { active: true } }],
  };
  const total = await db.supplyStock.count({ where });
  const pages = Math.max(1, Math.ceil(total / SUPPLY_PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  const items = await db.supplyStock.findMany({
    where,
    orderBy: [{ supply: { name: "asc" } }, { supply: { manufacturer: { name: "asc" } } }, { id: "asc" }],
    skip: (page - 1) * SUPPLY_PAGE_SIZE,
    take: SUPPLY_PAGE_SIZE,
    include: { supply: { include: { manufacturer: true } } },
  });
  return { items, total, page, pages };
}

export async function countStockSituations(db: PrismaClient): Promise<Record<StockSituation, number>> {
  const count = (situation: StockSituation) => db.supplyStock.count({ where: situationWhere(db, situation) });
  const [DISPONIVEL, BAIXO, SEM_ESTOQUE, INATIVO] = await Promise.all([count("DISPONIVEL"), count("BAIXO"), count("SEM_ESTOQUE"), count("INATIVO")]);
  return { DISPONIVEL, BAIXO, SEM_ESTOQUE, INATIVO };
}
