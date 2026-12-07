// Contagem de consultas: só artigo publicado que o usuário pode ler, e não conta o próprio autor.
import type { PrismaClient } from "@/generated/prisma/client";
import { canViewArticle } from "../domain/rules";

export async function registerArticleView(db: PrismaClient, actorId: number, articleId: number): Promise<boolean> {
  const [actor, article] = await Promise.all([
    db.user.findUnique({ where: { id: actorId } }),
    db.kbArticle.findUnique({ where: { id: articleId }, select: { id: true, status: true, visibility: true, authorId: true } }),
  ]);
  if (!actor || !article || article.status !== "PUBLICADO" || article.authorId === actorId) return false;
  if (!canViewArticle(actor, article)) return false;
  await db.kbArticle.update({ where: { id: articleId }, data: { viewCount: { increment: 1 } }, select: { id: true } });
  return true;
}
