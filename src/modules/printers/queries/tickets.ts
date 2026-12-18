// Impressoras nos PRs (somente leitura). Quem grava o vínculo é o ticket-service.
import type { PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient;

/**
 * Impressoras que podem ser escolhidas num PR: só nome, setor e local (visível a
 * solicitantes). `currentId` mantém na lista a já vinculada, mesmo inativa.
 */
export async function getTicketPrinterOptions(db: Db, currentId?: number | null) {
  const rows = await db.printer.findMany({
    where: { OR: [{ excludedAt: null, status: { not: "INATIVA" } }, ...(currentId ? [{ id: currentId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, location: true, room: true, sectorId: true, sector: { select: { name: true } } },
  });
  return rows.map(({ sector, ...p }) => ({ ...p, sectorName: sector.name }));
}
export type TicketPrinterOption = Awaited<ReturnType<typeof getTicketPrinterOptions>>[number];

/** Chamados vinculados a uma impressora, do mais recente para o mais antigo. */
export function getPrinterTickets(db: Db, printerId: number) {
  return db.ticket.findMany({
    where: { printerId },
    orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    select: { id: true, number: true, title: true, description: true, status: true, openedAt: true, assignee: { select: { name: true } } },
  });
}
