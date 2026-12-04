// Único ponto que grava manutenções. Cada operação registra o evento no histórico
// da impressora na mesma transação. Datas são as do momento do registro e uma
// manutenção encerrada não é mais alterada.
import type { Maintenance, PrismaClient } from "@/generated/prisma/client";
import type { MaintenanceType } from "@/generated/prisma/enums";
import { MAINTENANCE_STATUS_LABEL, isOpenMaintenance, statusAfterClosing, statusAfterOpening } from "../domain/maintenance";
import { PrinterError, canBeTechnician } from "../domain/rules";
import { cancelMaintenanceSchema, concludeMaintenanceSchema, openMaintenanceSchema, updateMaintenanceSchema } from "../domain/schemas";
import { applyStatus } from "./printer-service";
import { loadOperator, lockPrinter, parse, type Tx } from "./shared";

type Db = PrismaClient;
type Options = { now?: Date };
type Expected = { expectedUpdatedAt?: Date };
type Fields = { type: MaintenanceType; problem: string; technicianId: number; diagnosis?: string; notes?: string };
type Changes = Record<string, { de: unknown; para: unknown }>;

export async function openMaintenance(
  db: Db,
  actorId: number,
  input: Fields & { printerId: number; changeStatus?: boolean },
  opts: Options = {},
): Promise<Maintenance> {
  const data = parse(openMaintenanceSchema, input);
  const now = opts.now ?? new Date();
  return db.$transaction(async (tx) => {
    const actor = await loadOperator(tx, actorId);
    const printer = await lockPrinter(tx, data.printerId);
    if (printer.status === "INATIVA") {
      throw new PrinterError("TRANSICAO_INVALIDA", "Impressora inativa não recebe manutenção. Reative-a antes.");
    }
    const technician = await loadTechnician(tx, data.technicianId);
    const maintenance = await tx.maintenance.create({ data: { ...data, openedAt: now } });
    await addEvent(tx, maintenance, actor.id, "MANUTENCAO_ABERTA", now, {
      changes: diff({}, { tipo: data.type, tecnico: technician, problema: data.problem, diagnostico: data.diagnosis, observacoes: data.notes }),
    });
    const to = input.changeStatus ? statusAfterOpening(printer.status) : null;
    if (to) {
      await applyStatus(tx, { printer, actorId: actor.id, to, now, maintenanceId: maintenance.id, reason: statusReason("aberta", data.problem) });
    }
    return maintenance;
  });
}

export async function updateMaintenance(
  db: Db,
  actorId: number,
  input: Fields & Expected & { id: number; status: "ABERTA" | "EM_ANDAMENTO"; solution?: string },
  opts: Options = {},
): Promise<Maintenance> {
  const { id, ...data } = parse(updateMaintenanceSchema, input);
  const now = opts.now ?? new Date();
  return db.$transaction(async (tx) => {
    const actor = await loadOperator(tx, actorId);
    const { current } = await lockMaintenance(tx, id, input.expectedUpdatedAt);
    if (current.status === "EM_ANDAMENTO" && data.status === "ABERTA") {
      throw new PrinterError("TRANSICAO_INVALIDA", "Uma manutenção em andamento não volta para aberta.", "status");
    }
    const before = await tx.user.findUniqueOrThrow({ where: { id: current.technicianId }, select: { id: true, name: true } });
    const technician = data.technicianId === current.technicianId ? { id: before.id, nome: before.name } : await loadTechnician(tx, data.technicianId);
    const changes = diff(
      {
        situacao: current.status, tecnico: { id: before.id, nome: before.name }, tipo: current.type, problema: current.problem,
        diagnostico: current.diagnosis, solucao: current.solution, observacoes: current.notes,
      },
      {
        situacao: data.status, tecnico: technician, tipo: data.type, problema: data.problem,
        diagnostico: data.diagnosis, solucao: data.solution, observacoes: data.notes,
      },
    );
    if (Object.keys(changes).length === 0) throw new PrinterError("SEM_ALTERACAO", "Nada foi alterado.");
    const updated = await tx.maintenance.update({ where: { id }, data });
    await addEvent(tx, updated, actor.id, "MANUTENCAO_ATUALIZADA", now, { changes });
    return updated;
  });
}

export async function concludeMaintenance(
  db: Db,
  actorId: number,
  input: Expected & { id: number; solution: string; diagnosis?: string; notes?: string; changeStatus?: boolean },
  opts: Options = {},
): Promise<Maintenance> {
  const data = parse(concludeMaintenanceSchema, input);
  return close(db, actorId, input, opts, (current) => {
    // Campo não preenchido na conclusão mantém o que já estava registrado.
    const diagnosis = data.diagnosis ?? current.diagnosis;
    const notes = data.notes ?? current.notes;
    return {
      data: { status: "CONCLUIDA" as const, solution: data.solution, diagnosis, notes },
      type: "MANUTENCAO_CONCLUIDA" as const,
      changes: diff(
        { situacao: current.status, solucao: current.solution, diagnostico: current.diagnosis, observacoes: current.notes },
        { situacao: "CONCLUIDA", solucao: data.solution, diagnostico: diagnosis, observacoes: notes },
      ),
      reason: null,
      statusReason: statusReason("concluída", data.solution),
    };
  });
}

export async function cancelMaintenance(
  db: Db,
  actorId: number,
  input: Expected & { id: number; reason: string; changeStatus?: boolean },
  opts: Options = {},
): Promise<Maintenance> {
  const { reason } = parse(cancelMaintenanceSchema, input);
  return close(db, actorId, input, opts, (current) => ({
    data: { status: "CANCELADA" as const },
    type: "MANUTENCAO_CANCELADA" as const,
    changes: diff({ situacao: current.status }, { situacao: "CANCELADA" }),
    reason,
    statusReason: statusReason("cancelada", reason),
  }));
}

type Closing = {
  data: { status: "CONCLUIDA" | "CANCELADA"; solution?: string; diagnosis?: string | null; notes?: string | null };
  type: "MANUTENCAO_CONCLUIDA" | "MANUTENCAO_CANCELADA";
  changes: Changes;
  reason: string | null;
  statusReason: string;
};

async function close(
  db: Db,
  actorId: number,
  input: Expected & { id: number; changeStatus?: boolean },
  opts: Options,
  build: (current: Maintenance) => Closing,
): Promise<Maintenance> {
  const now = opts.now ?? new Date();
  return db.$transaction(async (tx) => {
    const actor = await loadOperator(tx, actorId);
    const { current, printer } = await lockMaintenance(tx, Number(input.id), input.expectedUpdatedAt);
    const closing = build(current);
    const updated = await tx.maintenance.update({ where: { id: current.id }, data: { ...closing.data, closedAt: now } });
    await addEvent(tx, updated, actor.id, closing.type, now, { changes: closing.changes, reason: closing.reason });
    if (input.changeStatus) {
      const otherOpen = await tx.maintenance.count({ where: { printerId: printer.id, status: { in: ["ABERTA", "EM_ANDAMENTO"] } } });
      const to = statusAfterClosing(printer.status, otherOpen);
      if (to) await applyStatus(tx, { printer, actorId: actor.id, to, now, maintenanceId: current.id, reason: closing.statusReason });
    }
    return updated;
  });
}

/** Trava a impressora (mesma ordem de todas as operações) e confere se a manutenção segue aberta. */
async function lockMaintenance(tx: Tx, id: number, expectedUpdatedAt?: Date) {
  const found = await tx.maintenance.findUnique({ where: { id }, select: { printerId: true } });
  if (!found) throw new PrinterError("NAO_ENCONTRADO", "Manutenção não encontrada.");
  const printer = await lockPrinter(tx, found.printerId);
  const current = await tx.maintenance.findUniqueOrThrow({ where: { id } });
  if (expectedUpdatedAt && current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
    throw new PrinterError("CONFLITO", "A manutenção foi alterada por outra pessoa. Confira a versão atual.");
  }
  if (!isOpenMaintenance(current.status)) {
    throw new PrinterError("TRANSICAO_INVALIDA", `Manutenção ${MAINTENANCE_STATUS_LABEL[current.status].toLowerCase()} não pode mais ser alterada.`);
  }
  return { current, printer };
}

async function loadTechnician(tx: Tx, id: number) {
  const user = await tx.user.findUnique({ where: { id } });
  if (!user || !canBeTechnician(user)) throw new PrinterError("DADOS_INVALIDOS", "Técnico inválido ou inativo.", "technicianId");
  return { id, nome: user.name };
}

/** Só o que mudou; ausente e nulo são a mesma coisa. */
function diff(before: Record<string, unknown>, after: Record<string, unknown>): Changes {
  const key = (v: unknown) => JSON.stringify((v as { id?: number } | null)?.id ?? v ?? null);
  return Object.fromEntries(
    Object.entries(after)
      .filter(([field, value]) => key(before[field]) !== key(value))
      .map(([field, value]) => [field, { de: before[field] ?? null, para: value ?? null }]),
  );
}

const statusReason = (what: string, detail: string) => `Manutenção ${what}: ${detail.length > 200 ? `${detail.slice(0, 200)}…` : detail}`;

async function addEvent(
  tx: Tx,
  maintenance: Maintenance,
  actorId: number,
  type: "MANUTENCAO_ABERTA" | "MANUTENCAO_ATUALIZADA" | "MANUTENCAO_CONCLUIDA" | "MANUTENCAO_CANCELADA",
  now: Date,
  extra: { changes: Changes; reason?: string | null },
) {
  await tx.printerEvent.create({
    data: {
      printerId: maintenance.printerId, maintenanceId: maintenance.id, actorId, type, createdAt: now,
      changes: extra.changes as object, reason: extra.reason,
    },
  });
}
