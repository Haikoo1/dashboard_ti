// Regras da visão geral: quem precisa de atenção (e por quê) e agrupamentos.
import type { PrinterStatus, TicketStatus } from "@/generated/prisma/enums";
import { ACTIVE_STATUSES } from "@/modules/tickets/status";

/** Recorrência: a partir de quantos PRs, em quantos dias. */
export const RECENT_THRESHOLD = 3;
export const RECENT_DAYS = 90;

export const recentSince = (now: Date) => new Date(now.getTime() - RECENT_DAYS * 86_400_000);

export type OverviewTicket = { status: TicketStatus; openedAt: Date; dueAt: Date; critical: boolean };
type Named = { id: number; name: string };
export type OverviewPrinter = Named & {
  status: PrinterStatus;
  sector: Named;
  manufacturer: Named;
  model: Named;
  tickets: OverviewTicket[];
};

export type AttentionItem = { id: number; name: string; status: PrinterStatus; sectorName: string; reasons: string[] };

export const isActiveTicket = (t: { status: TicketStatus }) => (ACTIVE_STATUSES as readonly TicketStatus[]).includes(t.status);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Motivos com o peso de cada um na ordenação. */
function evaluate(printer: OverviewPrinter, now: Date): { reason: string; weight: number }[] {
  const found: { reason: string; weight: number }[] = [];
  if (printer.status === "INDISPONIVEL") found.push({ reason: "Indisponível", weight: 8 });
  if (printer.status === "MANUTENCAO") found.push({ reason: "Em manutenção", weight: 1 });
  const active = printer.tickets.filter(isActiveTicket);
  const overdue = active.filter((t) => t.dueAt < now).length;
  if (overdue > 0) found.push({ reason: plural(overdue, "PR atrasado", "PRs atrasados"), weight: 4 });
  const critical = active.filter((t) => t.critical).length;
  if (critical > 0) found.push({ reason: plural(critical, "PR crítico em aberto", "PRs críticos em aberto"), weight: 4 });
  const since = recentSince(now);
  const recent = printer.tickets.filter((t) => t.status !== "CANCELADO" && t.openedAt >= since).length;
  if (recent >= RECENT_THRESHOLD) found.push({ reason: `${recent} PRs nos últimos ${RECENT_DAYS} dias`, weight: 2 });
  return found;
}

/** Impressoras que precisam de atenção, as mais graves primeiro. Inativas ficam de fora. */
export function attentionList(printers: OverviewPrinter[], now: Date): AttentionItem[] {
  return printers
    .filter((p) => p.status !== "INATIVA")
    .map((p) => ({ p, found: evaluate(p, now) }))
    .filter(({ found }) => found.length > 0)
    .map(({ p, found }) => ({ p, found, score: found.reduce((sum, f) => sum + f.weight, 0) }))
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, "pt-BR"))
    .map(({ p, found }) => ({ id: p.id, name: p.name, status: p.status, sectorName: p.sector.name, reasons: found.map((f) => f.reason) }));
}

export type Group = Named & { count: number };

export function groupPrinters(printers: OverviewPrinter[], key: (p: OverviewPrinter) => Named): Group[] {
  const groups = new Map<number, Group>();
  for (const printer of printers) {
    const { id, name } = key(printer);
    const group = groups.get(id) ?? { id, name, count: 0 };
    group.count += 1;
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}
