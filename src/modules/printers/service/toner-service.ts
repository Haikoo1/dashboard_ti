// Modelos de toner e compatibilidade por modelo de impressora. Somente administradores.
// Nada é excluído: desfazer um vínculo é desativá-lo. Estoque não faz parte deste módulo.
import type { PrismaClient, TonerCompatibility, TonerModel } from "@/generated/prisma/client";
import { PrinterError } from "../domain/rules";
import { compatibilityNotesSchema, compatibilitySchema, tonerModelSchema, type CompatibilityInput, type TonerModelInput } from "../domain/schemas";
import { guardUnique, loadRegistrar, parse, type Tx } from "./shared";

type Db = PrismaClient;

export async function createTonerModel(db: Db, actorId: number, input: TonerModelInput): Promise<TonerModel> {
  const data = parse(tonerModelSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await assertActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueCode(tx, data.manufacturerId, data.code);
      return tx.tonerModel.create({ data });
    }),
  );
}

export async function updateTonerModel(db: Db, actorId: number, input: TonerModelInput & { id: number; active: boolean }): Promise<TonerModel> {
  const data = parse(tonerModelSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      const toner = await tx.tonerModel.findUnique({ where: { id: input.id } });
      if (!toner) throw new PrinterError("NAO_ENCONTRADO", "Toner não encontrado.");
      if (data.manufacturerId !== toner.manufacturerId) await assertActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueCode(tx, data.manufacturerId, data.code, toner.id);
      return tx.tonerModel.update({ where: { id: toner.id }, data: { ...data, active: input.active } });
    }),
  );
}

/** Vincula um toner a um modelo de impressora. Um vínculo desfeito antes é reativado. */
export async function addTonerCompatibility(db: Db, actorId: number, input: CompatibilityInput): Promise<TonerCompatibility> {
  const data = parse(compatibilitySchema, input);
  const { printerModelId, tonerModelId } = data;
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await assertLinkable(tx, printerModelId, tonerModelId);
      const existing = await tx.tonerCompatibility.findUnique({ where: { printerModelId_tonerModelId: { printerModelId, tonerModelId } } });
      if (existing?.active) throw new PrinterError("DUPLICADO", "Este toner já está vinculado a este modelo.", "tonerModelId");
      if (existing) return tx.tonerCompatibility.update({ where: { id: existing.id }, data: { active: true, notes: data.notes } });
      return tx.tonerCompatibility.create({ data });
    }),
  );
}

/** Observação e situação do vínculo. Observação omitida fica como está. */
export async function updateTonerCompatibility(
  db: Db,
  actorId: number,
  input: { id: number; active: boolean; notes?: string | null },
): Promise<TonerCompatibility> {
  const notes = input.notes === undefined ? undefined : parse(compatibilityNotesSchema, input.notes, "notes");
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    const link = await tx.tonerCompatibility.findUnique({ where: { id: input.id } });
    if (!link) throw new PrinterError("NAO_ENCONTRADO", "Vínculo não encontrado.");
    if (input.active && !link.active) await assertLinkable(tx, link.printerModelId, link.tonerModelId);
    return tx.tonerCompatibility.update({ where: { id: link.id }, data: { active: input.active, notes } });
  });
}

async function assertLinkable(tx: Tx, printerModelId: number, tonerModelId: number) {
  const printerModel = await tx.printerModel.findUnique({ where: { id: printerModelId }, include: { manufacturer: true } });
  if (!printerModel?.active || !printerModel.manufacturer.active) {
    throw new PrinterError("DADOS_INVALIDOS", "Modelo de impressora inválido ou inativo.", "printerModelId");
  }
  const toner = await tx.tonerModel.findUnique({ where: { id: tonerModelId }, include: { manufacturer: true } });
  if (!toner?.active || !toner.manufacturer.active) throw new PrinterError("DADOS_INVALIDOS", "Toner inválido ou inativo.", "tonerModelId");
}

async function assertActiveManufacturer(tx: Tx, id: number) {
  const manufacturer = await tx.manufacturer.findUnique({ where: { id } });
  if (!manufacturer?.active) throw new PrinterError("DADOS_INVALIDOS", "Fabricante inválido ou inativo.", "manufacturerId");
}

async function assertUniqueCode(tx: Tx, manufacturerId: number, code: string, exceptId?: number) {
  const existing = await tx.tonerModel.findFirst({
    where: { manufacturerId, code: { equals: code, mode: "insensitive" }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (existing) throw new PrinterError("DUPLICADO", `Este fabricante já tem o toner "${existing.code}".`, "code");
}
