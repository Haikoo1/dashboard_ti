// Revisão de artigos publicados: restaurar versão antiga e sugestões de atualização.
//
// - Restaurar nunca apaga nada: cria uma versão nova com o texto da antiga ("restaurada da versão N").
// - O técnico não edita artigo publicado: envia uma sugestão com o texto completo e o motivo.
//   O administrador aplica (gera uma versão nova, creditada a quem sugeriu) ou recusa com motivo.
// - Sugestão só se aplica se o artigo continua na versão em que ela foi escrita.
import type { KbArticle, KbSuggestion, PrismaClient } from "@/generated/prisma/client";
import { KnowledgeError, canDecideSuggestion, canRestoreVersion, canSuggestUpdate, canViewArticle } from "../domain/rules";
import { decisionNoteSchema, suggestionSchema, type SuggestionInput } from "../domain/schemas";
import { lockArticle } from "./article-service";
import { loadActor, parse, type Options, type Tx } from "./shared";

type Expected = { expectedUpdatedAt?: Date };

const sameText = (a: { title: string; summary: string; content: string }, b: { title: string; summary: string; content: string }) =>
  a.title === b.title && a.summary === b.summary && a.content === b.content;

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export async function restoreVersion(
  db: PrismaClient,
  actorId: number,
  input: { articleId: number; number: number } & Expected,
): Promise<KbArticle> {
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    if (!canRestoreVersion(actor)) throw new KnowledgeError("SEM_PERMISSAO", "Somente o administrador restaura versões.");
    const current = await lockArticle(tx, input.articleId, input.expectedUpdatedAt);
    if (current.status === "ARQUIVADO") throw new KnowledgeError("TRANSICAO_INVALIDA", "Reabra o artigo arquivado antes de restaurar uma versão.");
    const target = await tx.kbArticleVersion.findUnique({ where: { articleId_number: { articleId: current.id, number: input.number } } });
    if (!target) throw new KnowledgeError("NAO_ENCONTRADO", "Versão não encontrada.");
    if (sameText(target, current)) throw new KnowledgeError("DADOS_INVALIDOS", "O artigo já está com o texto desta versão.");
    const number = current.currentVersion + 1;
    await tx.kbArticleVersion.create({
      data: {
        articleId: current.id,
        number,
        title: target.title,
        summary: target.summary,
        content: target.content,
        authorId: actorId,
        changeNote: `Restaurada da versão ${target.number}`,
        restoredFromNumber: target.number,
      },
    });
    return tx.kbArticle.update({ where: { id: current.id }, data: { title: target.title, summary: target.summary, content: target.content, currentVersion: number } });
  });
}

export async function createSuggestion(db: PrismaClient, actorId: number, input: SuggestionInput & { articleId: number }): Promise<KbSuggestion> {
  const data = parse(suggestionSchema, input);
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    const article = await lockArticle(tx, input.articleId);
    if (!canViewArticle(actor, article)) throw new KnowledgeError("NAO_ENCONTRADO", "Artigo não encontrado.");
    if (!canSuggestUpdate(actor, article)) {
      throw new KnowledgeError("SEM_PERMISSAO", "Só o técnico sugere atualização, e só em artigo publicado. O administrador edita direto.");
    }
    if (sameText(data, article)) throw new KnowledgeError("DADOS_INVALIDOS", "A sugestão não muda nada no artigo.", "content");
    const pending = await tx.kbSuggestion.count({ where: { articleId: article.id, authorId: actorId, status: "PENDENTE" } });
    if (pending > 0) throw new KnowledgeError("DUPLICADO", "Você já tem uma sugestão pendente para este artigo. Aguarde a decisão do administrador.");
    return tx.kbSuggestion.create({
      data: { articleId: article.id, authorId: actorId, baseVersion: article.currentVersion, title: data.title, summary: data.summary, content: data.content, reason: data.reason },
    });
  });
}

export async function decideSuggestion(
  db: PrismaClient,
  actorId: number,
  input: { id: number; decision: "APLICAR" | "RECUSAR"; note?: string },
  opts: Options = {},
): Promise<KbSuggestion> {
  const now = opts.now ?? new Date();
  const note = parse(decisionNoteSchema, input.note);
  if (input.decision === "RECUSAR" && !note) throw new KnowledgeError("DADOS_INVALIDOS", "Explique por que a sugestão foi recusada.", "note");
  return db.$transaction(async (tx) => {
    const actor = await loadActor(tx, actorId);
    if (!canDecideSuggestion(actor)) throw new KnowledgeError("SEM_PERMISSAO", "Somente o administrador decide sugestões.");
    const { articleId } = await findSuggestionArticle(tx, input.id);
    const article = await lockArticle(tx, articleId);
    await tx.$queryRaw`SELECT id FROM base_sugestoes WHERE id = ${input.id} FOR UPDATE`;
    const suggestion = await tx.kbSuggestion.findUniqueOrThrow({ where: { id: input.id } });
    if (suggestion.status !== "PENDENTE") throw new KnowledgeError("TRANSICAO_INVALIDA", "Esta sugestão já foi decidida.");

    if (input.decision === "APLICAR") {
      if (article.status !== "PUBLICADO") throw new KnowledgeError("TRANSICAO_INVALIDA", "O artigo não está mais publicado. Recuse a sugestão ou publique o artigo de novo.");
      if (article.currentVersion !== suggestion.baseVersion) {
        throw new KnowledgeError("CONFLITO", `O artigo mudou depois da sugestão (versão ${suggestion.baseVersion} → ${article.currentVersion}). Compare os textos e recuse, pedindo uma nova sugestão.`);
      }
      if (sameText(suggestion, article)) throw new KnowledgeError("DADOS_INVALIDOS", "O artigo já está com o texto sugerido.");
      const number = article.currentVersion + 1;
      await tx.kbArticleVersion.create({
        data: {
          articleId: article.id,
          number,
          title: suggestion.title,
          summary: suggestion.summary,
          content: suggestion.content,
          authorId: suggestion.authorId,
          changeNote: clip(`Sugestão aprovada: ${suggestion.reason}`, 300),
        },
      });
      await tx.kbArticle.update({ where: { id: article.id }, data: { title: suggestion.title, summary: suggestion.summary, content: suggestion.content, currentVersion: number } });
    }
    return tx.kbSuggestion.update({
      where: { id: suggestion.id },
      data: { status: input.decision === "APLICAR" ? "APLICADA" : "RECUSADA", decidedById: actorId, decidedAt: now, decisionNote: note },
    });
  });
}

async function findSuggestionArticle(tx: Tx, id: number): Promise<{ articleId: number }> {
  const found = await tx.kbSuggestion.findUnique({ where: { id }, select: { articleId: true } });
  if (!found) throw new KnowledgeError("NAO_ENCONTRADO", "Sugestão não encontrada.");
  return found;
}
