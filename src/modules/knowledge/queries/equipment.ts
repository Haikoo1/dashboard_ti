// Artigos e equipamentos: escolhas do editor, equipamentos de um artigo e artigos de um equipamento (leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { EquipmentIds } from "../domain/equipment";
import type { ArticleScope } from "../domain/rules";
import { readableWhere } from "./search";

type Db = PrismaClient;

/** Itens excluídos só aparecem se o artigo já os tiver vinculados. */
export async function getEquipmentChoices(db: Db, current?: EquipmentIds) {
  const shown = (ids: number[] = []) => ({ OR: [{ excludedAt: null }, { id: { in: ids } }] });
  const [printers, models, toners, manufacturers] = await Promise.all([
    db.printer.findMany({ where: shown(current?.printers), orderBy: { name: "asc" }, select: { id: true, name: true, model: { select: { name: true, manufacturer: { select: { name: true } } } } } }),
    db.printerModel.findMany({ where: shown(current?.printerModels), orderBy: [{ manufacturer: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, manufacturer: { select: { name: true } } } }),
    db.tonerModel.findMany({ where: shown(current?.tonerModels), orderBy: [{ manufacturer: { name: "asc" } }, { code: "asc" }], select: { id: true, name: true, code: true, manufacturer: { select: { name: true } } } }),
    db.manufacturer.findMany({ where: shown(current?.manufacturers), orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return {
    printers: printers.map((p) => ({ id: p.id, label: p.name, hint: `${p.model.manufacturer.name} ${p.model.name}` })),
    printerModels: models.map((m) => ({ id: m.id, label: `${m.manufacturer.name} ${m.name}` })),
    tonerModels: toners.map((t) => ({ id: t.id, label: t.name, hint: `${t.manufacturer.name} ${t.code}` })),
    manufacturers: manufacturers.map((m) => ({ id: m.id, label: m.name })),
  };
}

export type EquipmentChoices = Awaited<ReturnType<typeof getEquipmentChoices>>;

/** Ids já vinculados ao artigo (para o editor). */
export async function getArticleEquipmentIds(db: Db, articleId: number): Promise<EquipmentIds> {
  const [printers, printerModels, tonerModels, manufacturers] = await Promise.all([
    db.kbArticlePrinter.findMany({ where: { articleId }, select: { printerId: true } }),
    db.kbArticlePrinterModel.findMany({ where: { articleId }, select: { modelId: true } }),
    db.kbArticleTonerModel.findMany({ where: { articleId }, select: { tonerId: true } }),
    db.kbArticleManufacturer.findMany({ where: { articleId }, select: { manufacturerId: true } }),
  ]);
  return {
    printers: printers.map((r) => r.printerId),
    printerModels: printerModels.map((r) => r.modelId),
    tonerModels: tonerModels.map((r) => r.tonerId),
    manufacturers: manufacturers.map((r) => r.manufacturerId),
  };
}

/** Equipamentos do artigo com nome, para a página de leitura (equipe de TI). */
export async function getArticleEquipment(db: Db, articleId: number) {
  const [printers, models, toners, manufacturers] = await Promise.all([
    db.kbArticlePrinter.findMany({ where: { articleId }, select: { printer: { select: { id: true, name: true } } } }),
    db.kbArticlePrinterModel.findMany({ where: { articleId }, select: { model: { select: { id: true, name: true, manufacturer: { select: { name: true } } } } } }),
    db.kbArticleTonerModel.findMany({ where: { articleId }, select: { toner: { select: { id: true, name: true, code: true } } } }),
    db.kbArticleManufacturer.findMany({ where: { articleId }, select: { manufacturer: { select: { id: true, name: true } } } }),
  ]);
  return {
    printers: printers.map((r) => ({ id: r.printer.id, name: r.printer.name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    printerModels: models.map((r) => ({ id: r.model.id, name: `${r.model.manufacturer.name} ${r.model.name}` })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    tonerModels: toners.map((r) => ({ id: r.toner.id, name: `${r.toner.name} (${r.toner.code})` })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    manufacturers: manufacturers.map((r) => ({ id: r.manufacturer.id, name: r.manufacturer.name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  };
}

export type EquipmentArticle = { slug: string; title: string; summary: string; categoryName: string; reasons: string[] };

type Match = { reason: string; where: Prisma.KbArticleWhereInput };

/**
 * Artigos publicados que o usuário pode ler e que tratam do equipamento: vínculo direto
 * ou por um grupo mais amplo (modelo, fabricante). Os mais específicos aparecem primeiro.
 */
async function articlesFor(db: Db, scope: ArticleScope, matches: Match[], limit: number): Promise<EquipmentArticle[]> {
  if (matches.length === 0) return [];
  const rows = await db.kbArticle.findMany({
    where: { AND: [readableWhere(scope), { status: "PUBLICADO" }, { OR: matches.map((m) => m.where) }] },
    select: { id: true, slug: true, title: true, summary: true, updatedAt: true, category: { select: { name: true } } },
    take: 200,
  });
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const reasonsById = new Map<number, string[]>();
  await Promise.all(
    matches.map(async (m) => {
      const hit = await db.kbArticle.findMany({ where: { AND: [{ id: { in: ids } }, m.where] }, select: { id: true } });
      for (const h of hit) reasonsById.set(h.id, [...(reasonsById.get(h.id) ?? []), m.reason]);
    }),
  );
  const order = (reasons: string[]) => Math.min(...reasons.map((r) => matches.findIndex((m) => m.reason === r)));
  return rows
    .map((r) => ({ r, reasons: (reasonsById.get(r.id) ?? []).sort((a, b) => matches.findIndex((m) => m.reason === a) - matches.findIndex((m) => m.reason === b)) }))
    .sort((a, b) => order(a.reasons) - order(b.reasons) || b.r.updatedAt.getTime() - a.r.updatedAt.getTime())
    .slice(0, limit)
    .map(({ r, reasons }) => ({ slug: r.slug, title: r.title, summary: r.summary, categoryName: r.category.name, reasons }));
}

export function getArticlesForPrinter(
  db: Db,
  scope: ArticleScope,
  printer: { id: number; modelId: number; manufacturerId: number; modelName: string; manufacturerName: string },
  limit = 8,
) {
  return articlesFor(
    db,
    scope,
    [
      { reason: "Esta impressora", where: { printers: { some: { printerId: printer.id } } } },
      { reason: `Modelo ${printer.modelName}`, where: { printerModels: { some: { modelId: printer.modelId } } } },
      { reason: `Fabricante ${printer.manufacturerName}`, where: { manufacturers: { some: { manufacturerId: printer.manufacturerId } } } },
    ],
    limit,
  );
}

export function getArticlesForToner(
  db: Db,
  scope: ArticleScope,
  toner: { id: number; manufacturerId: number; manufacturerName: string },
  limit = 8,
) {
  return articlesFor(
    db,
    scope,
    [
      { reason: "Este modelo de toner", where: { tonerModels: { some: { tonerId: toner.id } } } },
      { reason: `Fabricante ${toner.manufacturerName}`, where: { manufacturers: { some: { manufacturerId: toner.manufacturerId } } } },
    ],
    limit,
  );
}
