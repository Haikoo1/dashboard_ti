// Instalações de suprimentos (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ACTIVE_STATUSES } from "@/modules/tickets/status";
import { INSTALLATION_PAGE_SIZE, type InstallationFilters } from "../domain/installation-filters";

const person = { select: { name: true } };
const include = {
  printer: { select: { id: true, name: true } },
  sector: { select: { name: true } },
  supply: { select: { id: true, name: true, code: true, type: true, color: true, manufacturer: { select: { name: true } } } },
  technician: person,
  removedBy: person,
  voidedBy: person,
  ticket: { select: { number: true } },
} satisfies Prisma.SupplyInstallationInclude;

export type InstallationRow = Prisma.SupplyInstallationGetPayload<{ include: typeof include }>;

const newestFirst: Prisma.SupplyInstallationOrderByWithRelationInput[] = [{ installedAt: "desc" }, { id: "desc" }];

const STATUS: Record<NonNullable<InstallationFilters["status"]>, Prisma.SupplyInstallationWhereInput> = {
  instaladas: { removedAt: null, voidedAt: null },
  retiradas: { removedAt: { not: null }, voidedAt: null },
  anuladas: { voidedAt: { not: null } },
};

export async function listInstallations(db: PrismaClient, f: InstallationFilters) {
  const contains = { contains: f.q, mode: "insensitive" as const };
  const where: Prisma.SupplyInstallationWhereInput = {
    ...(f.status && STATUS[f.status]),
    ...(f.printerId && { printerId: f.printerId }),
    ...(f.q && { OR: [{ printer: { name: contains } }, { supply: { name: contains } }, { supply: { code: contains } }, { notes: contains }] }),
  };
  const total = await db.supplyInstallation.count({ where });
  const pages = Math.max(1, Math.ceil(total / INSTALLATION_PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const items = await db.supplyInstallation.findMany({ where, orderBy: newestFirst, skip: (page - 1) * INSTALLATION_PAGE_SIZE, take: INSTALLATION_PAGE_SIZE, include });
  return { items, total, page, pages };
}

export async function getPrinterInstallations(db: PrismaClient, printerId: number) {
  return db.supplyInstallation.findMany({ where: { printerId }, orderBy: newestFirst, include });
}

/** PR com os suprimentos usados nele. */
export async function getTicketSupplies(db: PrismaClient, number: string) {
  return db.ticket.findUnique({
    where: { number },
    select: { number: true, status: true, printer: { select: { id: true, status: true } }, supplyInstallations: { orderBy: newestFirst, include } },
  });
}

/** Impressoras com ao menos uma instalação, para o filtro. */
export async function getInstalledPrinters(db: PrismaClient) {
  return db.printer.findMany({ where: { supplyInstallations: { some: {} } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** O que o formulário precisa: impressoras e o que está nelas, compatibilidades e responsáveis. */
export async function getInstallationChoices(db: PrismaClient) {
  const [printers, compatibilities, technicians] = await Promise.all([
    db.printer.findMany({
      where: { status: { not: "INATIVA" } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        modelId: true,
        sector: { select: { name: true } },
        tickets: { where: { status: { in: [...ACTIVE_STATUSES] } }, orderBy: { openedAt: "desc" }, select: { number: true, title: true } },
        supplyInstallations: {
          where: { removedAt: null, voidedAt: null },
          orderBy: newestFirst,
          select: { id: true, quantity: true, installedAt: true, supply: { select: { name: true, type: true, color: true } } },
        },
      },
    }),
    db.tonerCompatibility.findMany({
      where: { active: true },
      orderBy: [{ tonerModel: { name: "asc" } }, { id: "asc" }],
      select: {
        printerModelId: true,
        tonerModel: { select: { id: true, name: true, code: true, type: true, color: true, active: true, manufacturer: { select: { name: true } }, stock: { select: { quantity: true } } } },
      },
    }),
    db.user.findMany({ where: { active: true, role: { in: ["ADMIN", "TECNICO"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { printers, compatibilities, technicians };
}
export type InstallationChoices = Awaited<ReturnType<typeof getInstallationChoices>>;

/** Instalações de um modelo: as mais recentes e quantas existem. */
export async function getSupplyInstallations(db: PrismaClient, supplyId: number, take = 10) {
  const [items, total] = await Promise.all([
    db.supplyInstallation.findMany({ where: { supplyId }, orderBy: newestFirst, take, include }),
    db.supplyInstallation.count({ where: { supplyId } }),
  ]);
  return { items, total };
}
