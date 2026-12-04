// Compatibilidade entre suprimento e modelo de impressora. Somente administradores.
// Nada é excluído: desfazer um vínculo é desativá-lo.
import type { PrismaClient, TonerCompatibility } from "@/generated/prisma/client";
import { SupplyError } from "../domain/rules";
import { compatibilityNotesSchema, compatibilitySchema, type CompatibilityInput } from "../domain/schemas";
import { guardUnique, loadRegistrar, parse, type Tx } from "./shared";

/** Vincula um suprimento a um modelo de impressora. Um vínculo desfeito antes é reativado. */
export async function addTonerCompatibility(db: PrismaClient, actorId: number, input: CompatibilityInput): Promise<TonerCompatibility> {
  const data = parse(compatibilitySchema, input);
  const { printerModelId, tonerModelId } = data;
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await assertLinkable(tx, printerModelId, tonerModelId);
      const existing = await tx.tonerCompatibility.findUnique({ where: { printerModelId_tonerModelId: { printerModelId, tonerModelId } } });
      if (existing?.active) throw new SupplyError("DUPLICADO", "Este suprimento já está vinculado a este modelo.", "tonerModelId");
      if (existing) return tx.tonerCompatibility.update({ where: { id: existing.id }, data: { active: true, notes: data.notes } });
      return tx.tonerCompatibility.create({ data });
    }),
    "tonerModelId",
  );
}

/** Observação e situação do vínculo. Observação omitida fica como está. */
export async function updateTonerCompatibility(
  db: PrismaClient,
  actorId: number,
  input: { id: number; active: boolean; notes?: string | null },
): Promise<TonerCompatibility> {
  const notes = input.notes === undefined ? undefined : parse(compatibilityNotesSchema, input.notes, "notes");
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    const link = await tx.tonerCompatibility.findUnique({ where: { id: input.id } });
    if (!link) throw new SupplyError("NAO_ENCONTRADO", "Vínculo não encontrado.");
    if (input.active && !link.active) await assertLinkable(tx, link.printerModelId, link.tonerModelId);
    return tx.tonerCompatibility.update({ where: { id: link.id }, data: { active: input.active, notes } });
  });
}

async function assertLinkable(tx: Tx, printerModelId: number, tonerModelId: number) {
  const printerModel = await tx.printerModel.findUnique({ where: { id: printerModelId }, include: { manufacturer: true } });
  if (!printerModel?.active || !printerModel.manufacturer.active) {
    throw new SupplyError("DADOS_INVALIDOS", "Modelo de impressora inválido ou inativo.", "printerModelId");
  }
  const toner = await tx.tonerModel.findUnique({ where: { id: tonerModelId }, include: { manufacturer: true } });
  if (!toner?.active || !toner.manufacturer.active) throw new SupplyError("DADOS_INVALIDOS", "Suprimento inválido ou inativo.", "tonerModelId");
}
