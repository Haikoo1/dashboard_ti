// Vínculos do artigo com impressoras, modelos, toners e fabricantes (só leitura desses cadastros).
import { KnowledgeError } from "../domain/rules";
import { EQUIPMENT_KINDS, EQUIPMENT_LABEL, type EquipmentIds, type EquipmentKind } from "../domain/equipment";
import type { Tx } from "./shared";

/** Confere que todos os ids existem e não foram excluídos (salvo os que o artigo já tinha). */
export async function assertEquipmentExists(tx: Tx, ids: EquipmentIds, current?: EquipmentIds): Promise<void> {
  const where = (kind: EquipmentKind) => ({ id: { in: ids[kind] }, OR: [{ excludedAt: null }, { id: { in: current?.[kind] ?? [] } }] });
  const counts: Record<EquipmentKind, Promise<number>> = {
    printers: tx.printer.count({ where: where("printers") }),
    printerModels: tx.printerModel.count({ where: where("printerModels") }),
    tonerModels: tx.tonerModel.count({ where: where("tonerModels") }),
    manufacturers: tx.manufacturer.count({ where: where("manufacturers") }),
  };
  for (const kind of EQUIPMENT_KINDS) {
    if (ids[kind].length > 0 && (await counts[kind]) !== ids[kind].length) {
      throw new KnowledgeError("DADOS_INVALIDOS", `${EQUIPMENT_LABEL[kind]}: um dos itens escolhidos não existe mais.`, kind);
    }
  }
}

export async function readEquipment(tx: Tx, articleId: number): Promise<EquipmentIds> {
  const [printers, printerModels, tonerModels, manufacturers] = await Promise.all([
    tx.kbArticlePrinter.findMany({ where: { articleId }, select: { printerId: true } }),
    tx.kbArticlePrinterModel.findMany({ where: { articleId }, select: { modelId: true } }),
    tx.kbArticleTonerModel.findMany({ where: { articleId }, select: { tonerId: true } }),
    tx.kbArticleManufacturer.findMany({ where: { articleId }, select: { manufacturerId: true } }),
  ]);
  return {
    printers: printers.map((r) => r.printerId),
    printerModels: printerModels.map((r) => r.modelId),
    tonerModels: tonerModels.map((r) => r.tonerId),
    manufacturers: manufacturers.map((r) => r.manufacturerId),
  };
}

const sameIds = (a: number[], b: number[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;

export function sameEquipment(a: EquipmentIds, b: EquipmentIds): boolean {
  return EQUIPMENT_KINDS.every((k) => sameIds(a[k], b[k]));
}

/** Grava só os grupos que mudaram (apaga e recria o grupo). */
export async function writeEquipment(tx: Tx, articleId: number, next: EquipmentIds, current?: EquipmentIds): Promise<void> {
  const changed = (k: EquipmentKind) => !current || !sameIds(current[k], next[k]);
  if (changed("printers")) {
    await tx.kbArticlePrinter.deleteMany({ where: { articleId } });
    await tx.kbArticlePrinter.createMany({ data: next.printers.map((printerId) => ({ articleId, printerId })) });
  }
  if (changed("printerModels")) {
    await tx.kbArticlePrinterModel.deleteMany({ where: { articleId } });
    await tx.kbArticlePrinterModel.createMany({ data: next.printerModels.map((modelId) => ({ articleId, modelId })) });
  }
  if (changed("tonerModels")) {
    await tx.kbArticleTonerModel.deleteMany({ where: { articleId } });
    await tx.kbArticleTonerModel.createMany({ data: next.tonerModels.map((tonerId) => ({ articleId, tonerId })) });
  }
  if (changed("manufacturers")) {
    await tx.kbArticleManufacturer.deleteMany({ where: { articleId } });
    await tx.kbArticleManufacturer.createMany({ data: next.manufacturers.map((manufacturerId) => ({ articleId, manufacturerId })) });
  }
}
