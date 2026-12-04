// Único ponto que grava impressoras e o histórico delas.
// Cada operação roda em uma transação: ou grava a alteração e o evento, ou nada.
import type { Printer, PrismaClient } from "@/generated/prisma/client";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { diffPrinter, type PrinterSnapshot, type Ref } from "../domain/changes";
import { PRINTER_STATUS_LABEL, PrinterError, allowedStatusTransitions, canChangeStatus, canRegisterPrinters, requiresStatusReason } from "../domain/rules";
import { initialStatusSchema, printerSchema, reasonSchema, type PrinterData, type PrinterInput } from "../domain/schemas";
import { guardUnique, loadOperator, loadRegistrar, lockPrinter, parse, type Tx } from "./shared";

type Db = PrismaClient;
type Options = { now?: Date };
type Expected = { expectedUpdatedAt?: Date };

export async function createPrinter(
  db: Db,
  actorId: number,
  input: PrinterInput & { status?: PrinterStatus },
  opts: Options = {},
): Promise<Printer> {
  const data = parse(printerSchema, input);
  const status = parse(initialStatusSchema, input.status, "status");
  const now = opts.now ?? new Date();
  return guardUnique(
    db.$transaction(async (tx) => {
      const actor = await loadRegistrar(tx, actorId);
      await loadModel(tx, data.modelId, true);
      await loadSector(tx, data.sectorId, true);
      if (data.responsibleId !== null) await loadResponsible(tx, data.responsibleId, true);
      await assertUnique(tx, data);
      const printer = await tx.printer.create({ data: { ...data, status, createdAt: now } });
      await tx.printerEvent.create({ data: { printerId: printer.id, actorId: actor.id, type: "CADASTRO", toStatus: status, createdAt: now } });
      return printer;
    }),
  );
}

/**
 * Edita o cadastro. Recebe o formulário completo e registra um evento por grupo
 * alterado (dados, movimentação, rede). Identificação é só do administrador.
 */
export async function updatePrinter(
  db: Db,
  actorId: number,
  input: PrinterInput & { id: number; reason?: string } & Expected,
  opts: Options = {},
): Promise<Printer> {
  const data = parse(printerSchema, input);
  const reason = parse(reasonSchema, input.reason, "reason");
  const now = opts.now ?? new Date();
  return guardUnique(
    db.$transaction(async (tx) => {
      const actor = await loadOperator(tx, actorId);
      const printer = await lockPrinter(tx, input.id, input.expectedUpdatedAt);

      // Referências novas precisam estar ativas; as já gravadas continuam válidas.
      const before = await snapshot(tx, printer);
      const after = await snapshot(tx, { ...printer, ...data }, printer);
      const { events, identificationChanged } = diffPrinter(before, after);
      if (events.length === 0) throw new PrinterError("SEM_ALTERACAO", "Nenhuma informação foi alterada.");
      if (identificationChanged && !canRegisterPrinters(actor.role)) {
        throw new PrinterError("SEM_PERMISSAO", "Somente administradores alteram identificação, modelo, série e patrimônio.");
      }
      await assertUnique(tx, data, printer.id);

      const updated = await tx.printer.update({ where: { id: printer.id }, data });
      for (const event of events) {
        await tx.printerEvent.create({
          data: { printerId: printer.id, actorId: actor.id, type: event.type, changes: event.changes, reason, createdAt: now },
        });
      }
      return updated;
    }),
  );
}

export async function changePrinterStatus(
  db: Db,
  actorId: number,
  input: { id: number; to: PrinterStatus; reason?: string } & Expected,
  opts: Options = {},
): Promise<Printer> {
  const reason = parse(reasonSchema, input.reason, "reason");
  const now = opts.now ?? new Date();
  return db.$transaction(async (tx) => {
    const actor = await loadOperator(tx, actorId);
    const printer = await lockPrinter(tx, input.id, input.expectedUpdatedAt);
    const from = printer.status;
    if (!allowedStatusTransitions(from).includes(input.to)) {
      throw new PrinterError("TRANSICAO_INVALIDA", `Não é possível passar de ${PRINTER_STATUS_LABEL[from]} para ${PRINTER_STATUS_LABEL[input.to] ?? input.to}.`);
    }
    if (!canChangeStatus(actor.role, from, input.to)) {
      throw new PrinterError("SEM_PERMISSAO", "Somente administradores inativam ou reativam impressoras.");
    }
    if (requiresStatusReason(from, input.to) && !reason) throw new PrinterError("DADOS_INVALIDOS", "Informe o motivo.", "reason");

    return applyStatus(tx, { printer, actorId: actor.id, to: input.to, reason, now });
  });
}

/** Grava o novo status e o evento. Quem chama já conferiu as regras e travou a impressora. */
export async function applyStatus(
  tx: Tx,
  change: { printer: Printer; actorId: number; to: PrinterStatus; reason: string | null; now: Date; maintenanceId?: number },
): Promise<Printer> {
  const { printer, actorId, to, reason, now, maintenanceId } = change;
  const updated = await tx.printer.update({ where: { id: printer.id }, data: { status: to } });
  await tx.printerEvent.create({
    data: { printerId: printer.id, actorId, type: "STATUS_ALTERADO", fromStatus: printer.status, toStatus: to, reason, maintenanceId, createdAt: now },
  });
  return updated;
}

/** Valores com os nomes das referências, para o histórico. `current` = versão gravada. */
async function snapshot(tx: Tx, values: Printer | (Printer & PrinterData), current?: Printer): Promise<PrinterSnapshot> {
  const isNew = <K extends "modelId" | "sectorId" | "responsibleId">(key: K) => current !== undefined && values[key] !== current[key];
  const [model, sector, responsible] = [
    await loadModel(tx, values.modelId, isNew("modelId")),
    await loadSector(tx, values.sectorId, isNew("sectorId")),
    values.responsibleId === null ? null : await loadResponsible(tx, values.responsibleId, isNew("responsibleId")),
  ];
  return { ...values, model, sector, responsible };
}

async function loadModel(tx: Tx, id: number, mustBeActive: boolean): Promise<Ref> {
  const model = await tx.printerModel.findUnique({ where: { id }, include: { manufacturer: true } });
  if (!model || (mustBeActive && !(model.active && model.manufacturer.active))) {
    throw new PrinterError("DADOS_INVALIDOS", "Modelo inválido ou inativo.", "modelId");
  }
  return { id, nome: `${model.manufacturer.name} ${model.name}` };
}

async function loadSector(tx: Tx, id: number, mustBeActive: boolean): Promise<Ref> {
  const sector = await tx.sector.findUnique({ where: { id } });
  if (!sector || (mustBeActive && !sector.active)) throw new PrinterError("DADOS_INVALIDOS", "Setor inválido ou inativo.", "sectorId");
  return { id, nome: sector.name };
}

async function loadResponsible(tx: Tx, id: number, mustBeActive: boolean): Promise<Ref> {
  const user = await tx.user.findUnique({ where: { id } });
  if (!user || (mustBeActive && !user.active)) throw new PrinterError("DADOS_INVALIDOS", "Responsável inválido ou inativo.", "responsibleId");
  return { id, nome: user.name };
}

async function assertUnique(tx: Tx, data: PrinterData, exceptId?: number) {
  const other = exceptId ? { id: { not: exceptId } } : {};
  const checks = [
    { field: "name", label: "a identificação", value: data.name, where: { name: { equals: data.name, mode: "insensitive" as const } } },
    { field: "serialNumber", label: "o número de série", value: data.serialNumber, where: { serialNumber: data.serialNumber } },
    { field: "assetTag", label: "o patrimônio", value: data.assetTag, where: { assetTag: data.assetTag } },
  ];
  for (const check of checks) {
    if (check.value === null) continue;
    const existing = await tx.printer.findFirst({ where: { ...check.where, ...other }, select: { name: true } });
    if (existing) throw new PrinterError("DUPLICADO", `A impressora "${existing.name}" já usa ${check.label} informado.`, check.field);
  }
}
