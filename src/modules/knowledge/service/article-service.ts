// Cadastro, edição e mudança de status dos artigos.
//
// - Rascunho que nunca foi publicado é editado no lugar: não gera versão.
// - A versão 1 nasce na primeira publicação. Depois disso, toda alteração de título,
//   resumo ou conteúdo gera uma versão nova, com quem alterou e o resumo da alteração.
// - Nada é apagado: arquivar preserva o artigo.
import type { KbArticle, KbArticleStatus, PrismaClient } from "@/generated/prisma/client";
import {
  KnowledgeError,
  canChangeStatus,
  canCreateArticle,
  canEditArticle,
  canTransition,
} from "../domain/rules";
import { articleSchema, type ArticleInput } from "../domain/schemas";
import { slugify, type ParsedTag } from "../domain/slug";
import { assertEquipmentExists, readEquipment, sameEquipment, writeEquipment } from "./equipment-links";
import type { EquipmentIds } from "../domain/equipment";
import { guardUnique, loadActor, parse, type Options, type Tx } from "./shared";

type Expected = { expectedUpdatedAt?: Date };

export async function createArticle(db: PrismaClient, actorId: number, input: ArticleInput): Promise<KbArticle> {
  const data = parse(articleSchema, input);
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    if (!canCreateArticle(actor)) throw new KnowledgeError("SEM_PERMISSAO", "Somente a equipe de TI cria artigos.");
    await assertActiveChoices(tx, data.typeId, data.categoryId);
    const tags = await resolveTags(tx, data.tags);
    const slug = await freeSlug(tx, slugify(data.title));
    const article = await guardUnique(
      tx.kbArticle.create({
        data: {
          slug,
          title: data.title,
          summary: data.summary,
          content: data.content,
          keywords: data.keywords,
          typeId: data.typeId,
          categoryId: data.categoryId,
          authorId: actorId,
          visibility: data.visibility,
          // Destacar é decisão do administrador.
          featured: actor.role === "ADMIN" ? data.featured : false,
        },
      }),
      "Já existe um artigo com este endereço. Tente de novo.",
    );
    await tx.kbArticleTag.createMany({ data: tags.map((t) => ({ articleId: article.id, tagId: t.id })) });
    const equipment = equipmentOf(data);
    await assertEquipmentExists(tx, equipment);
    await writeEquipment(tx, article.id, equipment);
    const tickets = await resolveTickets(tx, data.tickets.numbers);
    await tx.kbArticleTicket.createMany({
      data: tickets.map((t) => ({ articleId: article.id, ticketId: t.id, origin: data.fromSolution ? ("SOLUCAO" as const) : ("MANUAL" as const), createdById: actorId })),
    });
    return article;
  });
}

export async function updateArticle(
  db: PrismaClient,
  actorId: number,
  input: ArticleInput & { id: number } & Expected,
): Promise<KbArticle> {
  const data = parse(articleSchema, input);
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    const current = await lockArticle(tx, input.id, input.expectedUpdatedAt);
    if (!canEditArticle(actor, current)) {
      throw new KnowledgeError("SEM_PERMISSAO", "Você não pode editar este artigo. Em artigo publicado, só o administrador altera o texto.");
    }
    await assertActiveChoices(tx, data.typeId, data.categoryId, current);
    const tags = await resolveTags(tx, data.tags);

    const textChanged = current.title !== data.title || current.summary !== data.summary || current.content !== data.content;
    const versioned = current.publishedAt !== null;
    const featured = actor.role === "ADMIN" ? data.featured : current.featured;
    const next = {
      title: data.title,
      summary: data.summary,
      content: data.content,
      keywords: data.keywords,
      typeId: data.typeId,
      categoryId: data.categoryId,
      visibility: data.visibility,
      featured,
    };

    const currentTags = await tx.kbArticleTag.findMany({ where: { articleId: current.id }, select: { tagId: true } });
    const sameTags = sameSet(currentTags.map((t) => t.tagId), tags.map((t) => t.id));
    const wantedTickets = await resolveTickets(tx, data.tickets.numbers);
    const currentTickets = await tx.kbArticleTicket.findMany({ where: { articleId: current.id }, select: { ticketId: true } });
    const sameTickets = sameSet(currentTickets.map((t) => t.ticketId), wantedTickets.map((t) => t.id));
    const wantedEquipment = equipmentOf(data);
    await assertEquipmentExists(tx, wantedEquipment);
    const currentEquipment = await readEquipment(tx, current.id);
    const sameEquip = sameEquipment(currentEquipment, wantedEquipment);
    const metaChanged =
      !sameTickets ||
      !sameEquip ||
      current.keywords !== next.keywords ||
      current.typeId !== next.typeId ||
      current.categoryId !== next.categoryId ||
      current.visibility !== next.visibility ||
      current.featured !== next.featured ||
      !sameTags;
    if (!textChanged && !metaChanged) return current;

    let version = current.currentVersion;
    if (textChanged && versioned) {
      version = current.currentVersion + 1;
      await tx.kbArticleVersion.create({
        data: {
          articleId: current.id,
          number: version,
          title: next.title,
          summary: next.summary,
          content: next.content,
          authorId: actorId,
          changeNote: data.changeNote,
        },
      });
    }
    if (!sameTags) {
      await tx.kbArticleTag.deleteMany({ where: { articleId: current.id } });
      await tx.kbArticleTag.createMany({ data: tags.map((t) => ({ articleId: current.id, tagId: t.id })) });
    }
    if (!sameEquip) await writeEquipment(tx, current.id, wantedEquipment, currentEquipment);
    if (!sameTickets) {
      // Quem tirou o PR da lista desfez o vínculo; os que sobraram mantêm a origem.
      const wanted = new Set(wantedTickets.map((t) => t.id));
      const have = new Set(currentTickets.map((t) => t.ticketId));
      await tx.kbArticleTicket.deleteMany({ where: { articleId: current.id, ticketId: { notIn: [...wanted] } } });
      await tx.kbArticleTicket.createMany({
        data: wantedTickets.filter((t) => !have.has(t.id)).map((t) => ({ articleId: current.id, ticketId: t.id, origin: "MANUAL" as const, createdById: actorId })),
      });
    }
    return tx.kbArticle.update({ where: { id: current.id }, data: { ...next, currentVersion: version } });
  });
}

/**
 * Muda o status do artigo.
 * - Enviar para revisão: o autor (ou o administrador), a partir de rascunho.
 * - Devolver para rascunho (recusar revisão ou reabrir arquivado): administrador ou o autor, em revisão.
 * - Publicar e arquivar: administrador.
 */
export async function changeArticleStatus(
  db: PrismaClient,
  actorId: number,
  input: { id: number; to: KbArticleStatus } & Expected,
  opts: Options = {},
): Promise<KbArticle> {
  const now = opts.now ?? new Date();
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    const current = await lockArticle(tx, input.id, input.expectedUpdatedAt);
    if (!canTransition(current.status, input.to)) {
      throw new KnowledgeError("TRANSICAO_INVALIDA", `Um artigo ${statusPhrase(current.status)} não pode ir para ${statusPhrase(input.to)}.`);
    }
    if (!canChangeStatus(actor, current, input.to)) throw new KnowledgeError("SEM_PERMISSAO", "Você não tem permissão para esta mudança de status.");

    if (input.to === "PUBLICADO") {
      // A primeira publicação fixa a versão 1 (o que foi aprovado).
      const hasVersion = (await tx.kbArticleVersion.count({ where: { articleId: current.id } })) > 0;
      if (!hasVersion) {
        await tx.kbArticleVersion.create({
          data: {
            articleId: current.id,
            number: current.currentVersion,
            title: current.title,
            summary: current.summary,
            content: current.content,
            authorId: current.authorId,
            changeNote: "Primeira publicação",
          },
        });
      }
      return tx.kbArticle.update({ where: { id: current.id }, data: { status: "PUBLICADO", publishedAt: now, archivedAt: null } });
    }
    if (input.to === "ARQUIVADO") return tx.kbArticle.update({ where: { id: current.id }, data: { status: "ARQUIVADO", archivedAt: now } });
    return tx.kbArticle.update({ where: { id: current.id }, data: { status: input.to, archivedAt: null } });
  });
}

const PHRASE: Record<KbArticleStatus, string> = { RASCUNHO: "em rascunho", EM_REVISAO: "em revisão", PUBLICADO: "publicado", ARQUIVADO: "arquivado" };
const statusPhrase = (s: KbArticleStatus) => PHRASE[s];

export async function lockArticle(tx: Tx, id: number, expectedUpdatedAt?: Date): Promise<KbArticle> {
  await tx.$queryRaw`SELECT id FROM base_artigos WHERE id = ${id} FOR NO KEY UPDATE`;
  const article = await tx.kbArticle.findUnique({ where: { id } });
  if (!article) throw new KnowledgeError("NAO_ENCONTRADO", "Artigo não encontrado.");
  if (expectedUpdatedAt && expectedUpdatedAt.getTime() !== article.updatedAt.getTime()) {
    throw new KnowledgeError("CONFLITO", "O artigo foi alterado por outra pessoa. Confira a versão atual antes de salvar.");
  }
  return article;
}

/** Categoria e tipo precisam estar ativos (o que o artigo já usa continua valendo). */
async function assertActiveChoices(tx: Tx, typeId: number, categoryId: number, current?: Pick<KbArticle, "typeId" | "categoryId">) {
  const [type, category] = await Promise.all([tx.kbType.findUnique({ where: { id: typeId } }), tx.kbCategory.findUnique({ where: { id: categoryId } })]);
  if (!type || (!type.active && current?.typeId !== typeId)) throw new KnowledgeError("DADOS_INVALIDOS", "Tipo de conteúdo inválido ou inativo.", "typeId");
  if (!category || (!category.active && current?.categoryId !== categoryId)) throw new KnowledgeError("DADOS_INVALIDOS", "Categoria inválida ou inativa.", "categoryId");
}

/** Reaproveita a tag que já existe (mesmo nome normalizado) e cria só as novas. */
async function resolveTags(tx: Tx, tags: ParsedTag[]): Promise<{ id: number }[]> {
  const resolved: { id: number }[] = [];
  for (const tag of tags) {
    const found = await tx.kbTag.findUnique({ where: { name: tag.name } });
    if (found) {
      if (!found.active) throw new KnowledgeError("DADOS_INVALIDOS", `A tag "${found.displayName}" está desativada.`, "tags");
      resolved.push({ id: found.id });
    } else {
      const created = await guardUnique(tx.kbTag.create({ data: tag }), "Tag duplicada. Tente de novo.", "tags");
      resolved.push({ id: created.id });
    }
  }
  return resolved;
}

const equipmentOf = (data: EquipmentIds): EquipmentIds => ({
  printers: data.printers,
  printerModels: data.printerModels,
  tonerModels: data.tonerModels,
  manufacturers: data.manufacturers,
});

/** Só lê os PRs (nunca os altera): confere que todos os números existem. */
async function resolveTickets(tx: Tx, numbers: string[]): Promise<{ id: number }[]> {
  if (numbers.length === 0) return [];
  const found = await tx.ticket.findMany({ where: { number: { in: numbers } }, select: { id: true, number: true } });
  const missing = numbers.filter((n) => !found.some((t) => t.number === n));
  if (missing.length > 0) throw new KnowledgeError("DADOS_INVALIDOS", `PR não encontrado: ${missing.join(", ")}.`, "tickets");
  return found.map((t) => ({ id: t.id }));
}

async function freeSlug(tx: Tx, base: string): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await tx.kbArticle.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw new KnowledgeError("DUPLICADO", "Não foi possível gerar um endereço para o artigo.", "title");
}

function sameSet(a: number[], b: number[]): boolean {
  return a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;
}
