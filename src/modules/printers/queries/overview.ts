// Visão geral das impressoras (somente leitura). Situação no momento da consulta.
import type { PrismaClient } from "@/generated/prisma/client";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { CRITICAL_LEVEL } from "@/modules/tickets/queries/list";
import { ACTIVE_STATUSES } from "@/modules/tickets/status";
import { attentionList, groupPrinters, isActiveTicket, recentSince, type OverviewPrinter } from "../domain/overview";

export async function getPrinterOverview(db: PrismaClient, now: Date) {
  const [rows, withTickets] = await Promise.all([
    db.printer.findMany({
      where: { excludedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        sector: { select: { id: true, name: true } },
        model: { select: { id: true, name: true, manufacturer: { select: { id: true, name: true } } } },
        // Só o que as regras usam: PRs em atendimento e os abertos recentemente.
        tickets: {
          where: { OR: [{ status: { in: [...ACTIVE_STATUSES] } }, { openedAt: { gte: recentSince(now) } }] },
          select: { status: true, openedAt: true, dueAt: true, priority: { select: { level: true } } },
        },
      },
    }),
    db.printer.count({ where: { excludedAt: null, tickets: { some: {} } } }),
  ]);

  const printers: OverviewPrinter[] = rows.map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    sector: p.sector,
    manufacturer: p.model.manufacturer,
    model: { id: p.model.id, name: `${p.model.manufacturer.name} ${p.model.name}` },
    tickets: p.tickets.map((t) => ({ status: t.status, openedAt: t.openedAt, dueAt: t.dueAt, critical: t.priority.level === CRITICAL_LEVEL })),
  }));

  const byStatus: Record<PrinterStatus, number> = { ATIVA: 0, INATIVA: 0, MANUTENCAO: 0, INDISPONIVEL: 0 };
  for (const p of printers) byStatus[p.status] += 1;

  return {
    total: printers.length,
    byStatus,
    withTickets,
    withOpenTickets: printers.filter((p) => p.tickets.some(isActiveTicket)).length,
    bySector: groupPrinters(printers, (p) => p.sector),
    byManufacturer: groupPrinters(printers, (p) => p.manufacturer),
    byModel: groupPrinters(printers, (p) => p.model),
    attention: attentionList(printers, now),
  };
}
export type PrinterOverview = Awaited<ReturnType<typeof getPrinterOverview>>;
