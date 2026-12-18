// Excluir impressoras, toners, modelos e fabricantes. O que nunca foi usado é apagado;
// o que tem histórico só ganha a data de exclusão e some das telas (o banco não apaga eventos).
import type { PrismaClient } from "@/generated/prisma/client";
import { PrinterError } from "../domain/rules";
import { loadRegistrar, lockPrinter, type Tx } from "./shared";

type Db = PrismaClient;
export type Deletion = "apagado" | "ocultado";

export async function deletePrinter(db: Db, actorId: number, id: number): Promise<Deletion> {
  return db.$transaction<Deletion>(async (tx) => {
    await loadRegistrar(tx, actorId);
    await lockPrinter(tx, id);
    const open = await tx.maintenance.count({ where: { printerId: id, status: { in: ["ABERTA", "EM_ANDAMENTO"] } } });
    if (open > 0) throw new PrinterError("DADOS_INVALIDOS", "Há manutenção em aberto. Conclua ou cancele antes de excluir.");
    await tx.printer.update({ where: { id }, data: { excludedAt: new Date() } });
    return "ocultado";
  });
}

export async function deletePrinterModel(db: Db, actorId: number, id: number): Promise<Deletion> {
  return db.$transaction<Deletion>(async (tx) => {
    await loadRegistrar(tx, actorId);
    await lockRow(tx, "modelos_impressora", id);
    const model = await tx.printerModel.findUnique({ where: { id } });
    if (!model || model.excludedAt) throw new PrinterError("NAO_ENCONTRADO", "Modelo não encontrado.");
    if ((await tx.printer.count({ where: { modelId: id, excludedAt: null } })) > 0) {
      throw new PrinterError("DADOS_INVALIDOS", "Este modelo tem impressoras. Exclua as impressoras antes.");
    }
    const used =
      (await tx.printer.count({ where: { modelId: id } })) +
      (await tx.tonerCompatibility.count({ where: { printerModelId: id } })) +
      (await tx.kbArticlePrinterModel.count({ where: { modelId: id } }));
    if (used === 0) {
      await tx.printerModel.delete({ where: { id } });
      return "apagado";
    }
    await tx.tonerCompatibility.updateMany({ where: { printerModelId: id }, data: { active: false } });
    await tx.printerModel.update({ where: { id }, data: { active: false, excludedAt: new Date() } });
    return "ocultado";
  });
}

export async function deleteManufacturer(db: Db, actorId: number, id: number): Promise<Deletion> {
  return db.$transaction<Deletion>(async (tx) => {
    await loadRegistrar(tx, actorId);
    await lockRow(tx, "fabricantes", id);
    const manufacturer = await tx.manufacturer.findUnique({ where: { id } });
    if (!manufacturer || manufacturer.excludedAt) throw new PrinterError("NAO_ENCONTRADO", "Fabricante não encontrado.");
    if ((await tx.printerModel.count({ where: { manufacturerId: id, excludedAt: null } })) > 0) {
      throw new PrinterError("DADOS_INVALIDOS", "Este fabricante tem modelos de impressora. Exclua os modelos antes.");
    }
    if ((await tx.tonerModel.count({ where: { manufacturerId: id, excludedAt: null } })) > 0) {
      throw new PrinterError("DADOS_INVALIDOS", "Este fabricante tem toners. Exclua os toners antes.");
    }
    const used =
      (await tx.printerModel.count({ where: { manufacturerId: id } })) +
      (await tx.tonerModel.count({ where: { manufacturerId: id } })) +
      (await tx.kbArticleManufacturer.count({ where: { manufacturerId: id } }));
    if (used === 0) {
      await tx.manufacturer.delete({ where: { id } });
      return "apagado";
    }
    await tx.manufacturer.update({ where: { id }, data: { active: false, excludedAt: new Date() } });
    return "ocultado";
  });
}

/** Toner sempre é ocultado: o cadastro já nasce com estoque e histórico protegidos. */
export async function deleteSupply(db: Db, actorId: number, id: number): Promise<Deletion> {
  return db.$transaction<Deletion>(async (tx) => {
    await loadRegistrar(tx, actorId);
    await lockRow(tx, "modelos_toner", id);
    // Mesma ordem das movimentações: primeiro o toner, depois o estoque.
    await tx.$queryRaw`SELECT id FROM estoque_suprimentos WHERE suprimento_id = ${id} FOR UPDATE`;
    const supply = await tx.tonerModel.findUnique({ where: { id }, include: { stock: true } });
    if (!supply || supply.excludedAt) throw new PrinterError("NAO_ENCONTRADO", "Suprimento não encontrado.");
    if ((supply.stock?.quantity ?? 0) > 0) {
      throw new PrinterError("DADOS_INVALIDOS", "Ainda há unidades em estoque. Dê baixa no saldo antes de excluir.");
    }
    if (supply.active) await tx.supplyEvent.create({ data: { supplyId: id, actorId, type: "DESATIVADO" } });
    await tx.tonerCompatibility.updateMany({ where: { tonerModelId: id }, data: { active: false } });
    await tx.tonerModel.update({ where: { id }, data: { active: false, excludedAt: new Date() } });
    return "ocultado";
  });
}

/** Trava a linha para que um cadastro novo não se apoie nela durante a exclusão. */
async function lockRow(tx: Tx, table: "modelos_impressora" | "fabricantes" | "modelos_toner", id: number) {
  if (table === "fabricantes") await tx.$queryRaw`SELECT id FROM fabricantes WHERE id = ${id} FOR UPDATE`;
  else if (table === "modelos_toner") await tx.$queryRaw`SELECT id FROM modelos_toner WHERE id = ${id} FOR UPDATE`;
  else await tx.$queryRaw`SELECT id FROM modelos_impressora WHERE id = ${id} FOR UPDATE`;
}
