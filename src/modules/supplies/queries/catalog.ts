// Consultas do cadastro de suprimentos (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { SUPPLY_PAGE_SIZE, type SupplyListFilters } from "../domain/list-filters";

export async function listSupplies(db: PrismaClient, filters: SupplyListFilters) {
  const contains = { contains: filters.q, mode: "insensitive" as const };
  const where: Prisma.TonerModelWhereInput = {
    excludedAt: null,
    ...(filters.status !== "todos" && { active: filters.status === "ativos" }),
    ...(filters.type && { type: filters.type }),
    ...(filters.manufacturerId && { manufacturerId: filters.manufacturerId }),
    ...(filters.q && { OR: [{ name: contains }, { code: contains }, { manufacturer: { name: contains } }] }),
  };
  const total = await db.tonerModel.count({ where });
  const pages = Math.max(1, Math.ceil(total / SUPPLY_PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  const items = await db.tonerModel.findMany({
    where,
    orderBy: [{ name: "asc" }, { manufacturer: { name: "asc" } }, { id: "asc" }],
    skip: (page - 1) * SUPPLY_PAGE_SIZE,
    take: SUPPLY_PAGE_SIZE,
    /** _count.printers: modelos de impressora com vínculo ativo. */
    include: { manufacturer: true, stock: true, _count: { select: { printers: { where: { active: true } } } } },
  });
  return { items, total, page, pages };
}
export type SupplyList = Awaited<ReturnType<typeof listSupplies>>;

export async function getSupplyDetail(db: PrismaClient, id: number) {
  const supply = await db.tonerModel.findUnique({
    where: { id },
    include: {
      manufacturer: true,
      stock: true,
      _count: { select: { movements: true } },
      printers: {
        orderBy: [{ active: "desc" }, { printerModel: { name: "asc" } }],
        include: { printerModel: { include: { manufacturer: true, _count: { select: { printers: { where: { excludedAt: null } } } } } } },
      },
      events: { orderBy: { id: "desc" }, include: { actor: { select: { name: true } } } },
    },
  });
  if (!supply) return null;
  const { printers, ...rest } = supply;
  const tonerModel = { code: supply.code, manufacturer: supply.manufacturer };
  return { ...rest, compatibilities: printers.map((link) => ({ ...link, tonerModel })) };
}
export type SupplyDetail = NonNullable<Awaited<ReturnType<typeof getSupplyDetail>>>;

/** Fabricantes oferecidos no formulário: ativos, mais o que o cadastro já usa. */
export async function getManufacturerChoices(db: PrismaClient, currentId?: number) {
  return db.manufacturer.findMany({ where: { OR: [{ active: true }, { id: currentId ?? 0 }] }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}
export type ManufacturerChoices = Awaited<ReturnType<typeof getManufacturerChoices>>;

/** Modelos de impressora que podem receber um vínculo novo. */
export async function getPrinterModelChoices(db: PrismaClient) {
  return db.printerModel.findMany({
    where: { active: true, manufacturer: { active: true } },
    orderBy: [{ manufacturer: { name: "asc" } }, { name: "asc" }],
    include: { manufacturer: true },
  });
}
export type PrinterModelChoices = Awaited<ReturnType<typeof getPrinterModelChoices>>;
