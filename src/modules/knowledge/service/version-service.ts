// Restaurar versão antiga: nunca apaga nada, cria uma versão nova com o texto da antiga ("restaurada da versão N").
import type { KbArticle, PrismaClient } from "@/generated/prisma/client";
import { KnowledgeError, canRestoreVersion } from "../domain/rules";
import { lockArticle } from "./article-service";
import { loadActor } from "./shared";

type Expected = { expectedUpdatedAt?: Date };

const sameText = (a: { title: string; summary: string; content: string }, b: { title: string; summary: string; content: string }) =>
  a.title === b.title && a.summary === b.summary && a.content === b.content;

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

