// "Foi útil?": um voto por artigo e usuário; votar de novo troca o voto anterior.
// Sem login real, o usuário vem do cookie: o voto é indicativo (limitação documentada).
import type { KbRating, PrismaClient } from "@/generated/prisma/client";
import { KnowledgeError, canRateArticle } from "../domain/rules";
import { ratingSchema, type RatingInput } from "../domain/schemas";
import { loadActor, parse } from "./shared";

async function loadRatableArticle(tx: Parameters<typeof loadActor>[0], actorId: number, articleId: number) {
  const actor = await loadActor(tx, actorId);
  const article = await tx.kbArticle.findUnique({ where: { id: articleId }, select: { id: true, status: true, visibility: true, authorId: true } });
  if (!article) throw new KnowledgeError("NAO_ENCONTRADO", "Artigo não encontrado.");
  if (!canRateArticle(actor, article)) {
    throw new KnowledgeError("SEM_PERMISSAO", "Você não pode avaliar este artigo (só publicados, e não os seus).");
  }
  return article;
}

export async function rateArticle(db: PrismaClient, actorId: number, input: RatingInput & { articleId: number }): Promise<KbRating> {
  const { helpful, reason } = parse(ratingSchema, input);
  return db.$transaction(async (tx) => {
    const article = await loadRatableArticle(tx, actorId, input.articleId);
    // Motivo só acompanha "não foi útil".
    const stored = helpful ? null : reason;
    return tx.kbRating.upsert({
      where: { articleId_userId: { articleId: article.id, userId: actorId } },
      create: { articleId: article.id, userId: actorId, helpful, reason: stored },
      update: { helpful, reason: stored },
    });
  });
}

export async function removeRating(db: PrismaClient, actorId: number, articleId: number): Promise<void> {
  await db.$transaction(async (tx) => {
    await loadActor(tx, actorId);
    await tx.kbRating.deleteMany({ where: { articleId, userId: actorId } });
  });
}
