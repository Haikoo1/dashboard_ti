// Listagem de impressoras (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { PAGE_SIZE, compareIp, type PrinterListFilters } from "../domain/list-filters";

export type PrinterListItem = {
  id: number;
  name: string;
  manufacturerName: string;
  modelName: string;
  assetTag: string | null;
  serialNumber: string | null;
  sectorName: string;
  location: string | null;
  room: string | null;
  ipAddress: string | null;
  status: PrinterStatus;
  updatedAt: Date;
};

export type PrinterListResult = { items: PrinterListItem[]; total: number; page: number; pageCount: number };

export async function listPrinters(db: PrismaClient, filters: PrinterListFilters): Promise<PrinterListResult> {
  const where = whereOf(filters);
  const total = await db.printer.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const skip = (page - 1) * PAGE_SIZE;
  const include = { model: { include: { manufacturer: true } }, sector: true } as const;

  let rows;
  if (filters.sort === "ip") {
    // O banco guarda o IP como texto; a ordem numérica é calculada aqui.
    const all = await db.printer.findMany({ where, select: { id: true, ipAddress: true, name: true } });
    const sign = filters.direction === "asc" ? 1 : -1;
    all.sort((a, b) => {
      if (a.ipAddress === null || b.ipAddress === null) return Number(a.ipAddress === null) - Number(b.ipAddress === null) || a.name.localeCompare(b.name);
      return sign * compareIp(a.ipAddress, b.ipAddress) || a.name.localeCompare(b.name);
    });
    const ids = all.slice(skip, skip + PAGE_SIZE).map((p) => p.id);
    const found = await db.printer.findMany({ where: { id: { in: ids } }, include });
    rows = ids.map((id) => found.find((p) => p.id === id)!);
  } else {
    rows = await db.printer.findMany({ where, include, orderBy: orderBy(filters), skip, take: PAGE_SIZE });
  }

  return {
    total,
    page,
    pageCount,
    items: rows.map((p) => ({
      id: p.id,
      name: p.name,
      manufacturerName: p.model.manufacturer.name,
      modelName: p.model.name,
      assetTag: p.assetTag,
      serialNumber: p.serialNumber,
      sectorName: p.sector.name,
      location: p.location,
      room: p.room,
      ipAddress: p.ipAddress,
      status: p.status,
      updatedAt: p.updatedAt,
    })),
  };
}

function whereOf(f: PrinterListFilters): Prisma.PrinterWhereInput {
  const contains = f.q ? { contains: f.q, mode: "insensitive" as const } : null;
  return {
    excludedAt: null,
    ...(f.sectorId && { sectorId: f.sectorId }),
    ...(f.modelId && { modelId: f.modelId }),
    ...(f.manufacturerId && { model: { manufacturerId: f.manufacturerId } }),
    ...(f.status && { status: f.status }),
    ...(contains && {
      OR: [{ name: contains }, { assetTag: contains }, { serialNumber: contains }, { ipAddress: contains }, { model: { name: contains } }],
    }),
  };
}

function orderBy(f: PrinterListFilters): Prisma.PrinterOrderByWithRelationInput[] {
  const d = f.direction;
  const nullable = { sort: d, nulls: "last" as const };
  const main: Record<Exclude<PrinterListFilters["sort"], "ip">, Prisma.PrinterOrderByWithRelationInput> = {
    identificacao: { name: d },
    fabricante: { model: { manufacturer: { name: d } } },
    modelo: { model: { name: d } },
    patrimonio: { assetTag: nullable },
    serie: { serialNumber: nullable },
    setor: { sector: { name: d } },
    localizacao: { location: nullable },
    status: { status: d },
    atualizacao: { updatedAt: d },
  };
  return [main[f.sort as keyof typeof main], { name: "asc" }, { id: "asc" }];
}
