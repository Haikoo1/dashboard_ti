// Consultas do catálogo e dos formulários de impressoras (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";

export async function getCatalog(db: PrismaClient) {
  const [manufacturers, models, toners, compatibilities] = await Promise.all([
    db.manufacturer.findMany({
      where: { excludedAt: null },
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: { _count: { select: { printerModels: { where: { excludedAt: null } } } } },
    }),
    db.printerModel.findMany({
      where: { excludedAt: null },
      orderBy: [{ active: "desc" }, { manufacturer: { name: "asc" } }, { name: "asc" }],
      include: { manufacturer: true, _count: { select: { printers: { where: { excludedAt: null } } } } },
    }),
    db.tonerModel.findMany({
      where: { excludedAt: null },
      orderBy: [{ active: "desc" }, { manufacturer: { name: "asc" } }, { code: "asc" }],
      /** _count.printers: modelos de impressora com vínculo ativo. */
      include: { manufacturer: true, _count: { select: { printers: { where: { active: true } } } } },
    }),
    db.tonerCompatibility.findMany({
      where: { printerModel: { excludedAt: null }, tonerModel: { excludedAt: null } },
      orderBy: [{ active: "desc" }, { printerModel: { name: "asc" } }, { tonerModel: { code: "asc" } }],
      include: { printerModel: { include: { manufacturer: true } }, tonerModel: { include: { manufacturer: true } } },
    }),
  ]);
  return { manufacturers, models, toners, compatibilities };
}
export type Catalog = Awaited<ReturnType<typeof getCatalog>>;

/** Toners que podem receber um vínculo novo: ativos, de fabricante ativo. */
export async function getTonerChoices(db: PrismaClient) {
  return db.tonerModel.findMany({
    where: { active: true, manufacturer: { active: true } },
    orderBy: [{ manufacturer: { name: "asc" } }, { code: "asc" }],
    include: { manufacturer: true },
  });
}

/** Toners com vínculo ativo para um modelo de impressora (o toner em si pode estar inativo). */
export async function getPrinterSupplies(db: PrismaClient, printerModelId: number) {
  return db.tonerCompatibility.findMany({
    where: { printerModelId, active: true },
    orderBy: { tonerModel: { code: "asc" } },
    include: { tonerModel: { include: { manufacturer: true, stock: true } }, printerModel: { include: { manufacturer: true } } },
  });
}
export type PrinterSupplies = Awaited<ReturnType<typeof getPrinterSupplies>>;

export async function getListOptions(db: PrismaClient) {
  const [sectors, manufacturers, models] = await Promise.all([
    db.sector.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.manufacturer.findMany({ where: { excludedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.printerModel.findMany({
      where: { excludedAt: null },
      orderBy: [{ manufacturer: { name: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, manufacturerId: true, manufacturer: { select: { name: true } } },
    }),
  ]);
  return { sectors, manufacturers, models: models.map((m) => ({ id: m.id, manufacturerId: m.manufacturerId, name: `${m.manufacturer.name} ${m.name}` })) };
}
export type ListOptions = Awaited<ReturnType<typeof getListOptions>>;

/** Opções do formulário: só registros ativos, mais os que a impressora já usa. */
export async function getFormOptions(db: PrismaClient, current?: { modelId: number; sectorId: number }) {
  const [models, sectors] = await Promise.all([
    db.printerModel.findMany({
      where: { OR: [{ active: true, manufacturer: { active: true } }, { id: current?.modelId ?? 0 }] },
      orderBy: [{ manufacturer: { name: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, manufacturer: { select: { name: true } } },
    }),
    db.sector.findMany({ where: { OR: [{ active: true }, { id: current?.sectorId ?? 0 }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { models: models.map((m) => ({ id: m.id, name: `${m.manufacturer.name} ${m.name}` })), sectors };
}
export type FormOptions = Awaited<ReturnType<typeof getFormOptions>>;

/** IP ou MAC repetido em outra impressora que não esteja inativa: aviso, não bloqueio. */
export async function findNetworkDuplicates(db: PrismaClient, printer: { id: number; ipAddress: string | null; macAddress: string | null }) {
  const match = [
    ...(printer.ipAddress ? [{ ipAddress: printer.ipAddress }] : []),
    ...(printer.macAddress ? [{ macAddress: printer.macAddress }] : []),
  ];
  if (match.length === 0) return [];
  const others = await db.printer.findMany({
    where: { id: { not: printer.id }, excludedAt: null, status: { not: "INATIVA" }, OR: match },
    orderBy: { name: "asc" },
    select: { name: true, ipAddress: true, macAddress: true },
  });
  return others.flatMap((o) => [
    ...(printer.ipAddress && o.ipAddress === printer.ipAddress ? [{ name: o.name, what: "IP" as const }] : []),
    ...(printer.macAddress && o.macAddress === printer.macAddress ? [{ name: o.name, what: "MAC" as const }] : []),
  ]);
}
