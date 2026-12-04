// Reconstrói status e setor de uma impressora pelos eventos e compara com o gravado.
import type { MaintenanceStatus, PrinterEventType, PrinterStatus } from "@/generated/prisma/enums";
import { isOpenMaintenance } from "./maintenance";

export type CheckEvent = { type: PrinterEventType; fromStatus: PrinterStatus | null; toStatus: PrinterStatus | null; changes: unknown };

/** `events` em ordem de gravação. Retorna a lista de problemas (vazia = íntegro). */
export function checkPrinterHistory(printer: { status: PrinterStatus; sectorId: number }, events: CheckEvent[]): string[] {
  const [first, ...rest] = events;
  if (first?.type !== "CADASTRO") return ["o primeiro evento não é o cadastro"];

  const problems: string[] = [];
  const sectorChanges = rest.map(sectorChange).filter((c) => c !== null);
  let status = first.toStatus;
  // O setor inicial é o "de" da primeira mudança; sem mudanças, o atual.
  let sectorId = sectorChanges[0]?.from ?? printer.sectorId;

  for (const [index, event] of rest.entries()) {
    const where = `evento ${index + 2}`;
    if (event.type === "CADASTRO") problems.push(`${where}: cadastro repetido`);
    if (event.type === "STATUS_ALTERADO") {
      if (event.fromStatus !== status) problems.push(`${where}: status anterior não confere`);
      status = event.toStatus;
    }
    const change = sectorChange(event);
    if (change) {
      if (change.from !== sectorId) problems.push(`${where}: setor anterior não confere`);
      sectorId = change.to;
    }
  }
  if (status !== printer.status) problems.push("status gravado difere do histórico");
  if (sectorId !== printer.sectorId) problems.push("setor gravado difere do histórico");
  return problems;
}

/** `events`: os eventos ligados a uma manutenção, em ordem de gravação. */
export function checkMaintenanceHistory(maintenance: { status: MaintenanceStatus }, events: { type: PrinterEventType }[]): string[] {
  if (events[0]?.type !== "MANUTENCAO_ABERTA") return ["sem o evento de abertura"];
  const closed = events.map((e) => CLOSING[e.type]).filter((s) => s !== undefined);
  const expected = isOpenMaintenance(maintenance.status) ? [] : [maintenance.status];
  return closed.join() === expected.join() ? [] : ["situação gravada difere do histórico"];
}

const CLOSING: Partial<Record<PrinterEventType, MaintenanceStatus>> = { MANUTENCAO_CONCLUIDA: "CONCLUIDA", MANUTENCAO_CANCELADA: "CANCELADA" };

function sectorChange(event: CheckEvent): { from: number; to: number } | null {
  if (event.type !== "MOVIMENTACAO") return null;
  const sector = (event.changes as { setor?: { de?: { id?: number }; para?: { id?: number } } } | null)?.setor;
  return sector?.de?.id && sector.para?.id ? { from: sector.de.id, to: sector.para.id } : null;
}
