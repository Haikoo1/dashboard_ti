// Histórico de versões, sugestões e fila de revisão (somente leitura).
import type { PrismaClient, User } from "@/generated/prisma/client";

type Db = PrismaClient;

export async function listVersions(db: Db, articleId: number) {
  return db.kbArticleVersion.findMany({
    where: { articleId },
    orderBy: { number: "desc" },
    select: { id: true, number: true, title: true, changeNote: true, restoredFromNumber: true, createdAt: true, author: { select: { id: true, name: true } } },
  });
}

export async function getVersion(db: Db, articleId: number, number: number) {
  return db.kbArticleVersion.findUnique({
    where: { articleId_number: { articleId, number } },
    select: { number: true, title: true, summary: true, content: true, changeNote: true, restoredFromNumber: true, createdAt: true, author: { select: { id: true, name: true } } },
  });
}

export async function getSuggestion(db: Db, id: number) {
  return db.kbSuggestion.findUnique({
    where: { id },
    include: {
      author: { select: { id: true, name: true } },
      decidedBy: { select: { id: true, name: true } },
      article: { select: { id: true, slug: true, title: true, summary: true, content: true, status: true, currentVersion: true, updatedAt: true, visibility: true, authorId: true } },
    },
  });
}

/** Sugestão pendente do usuário para o artigo (limite de uma por pessoa). */
export async function getPendingSuggestionOf(db: Db, articleId: number, authorId: number) {
  return db.kbSuggestion.findFirst({ where: { articleId, authorId, status: "PENDENTE" }, select: { id: true } });
}

export async function countPendingSuggestions(db: Db, articleId: number) {
  return db.kbSuggestion.count({ where: { articleId, status: "PENDENTE" } });
}

/**
 * Fila de revisão. Administrador: tudo que espera decisão. Técnico: só o que é dele
 * (os próprios artigos em revisão e as próprias sugestões, com a decisão recebida).
 */
export async function getReviewQueue(db: Db, viewer: Pick<User, "id" | "role">) {
  const admin = viewer.role === "ADMIN";
  const [inReview, suggestions] = await Promise.all([
    db.kbArticle.findMany({
      where: { status: "EM_REVISAO", ...(admin ? {} : { authorId: viewer.id }) },
      orderBy: { updatedAt: "asc" },
      select: {
        id: true,
        slug: true,
        title: true,
        summary: true,
        updatedAt: true,
        authorId: true,
        status: true,
        category: { select: { name: true } },
        author: { select: { name: true } },
      },
    }),
    db.kbSuggestion.findMany({
      where: admin ? { status: "PENDENTE" } : { authorId: viewer.id },
      orderBy: admin ? { createdAt: "asc" } : [{ status: "asc" }, { createdAt: "desc" }],
      take: admin ? 100 : 30,
      select: {
        id: true,
        reason: true,
        status: true,
        createdAt: true,
        decidedAt: true,
        decisionNote: true,
        baseVersion: true,
        article: { select: { slug: true, title: true, currentVersion: true } },
        author: { select: { name: true } },
        decidedBy: { select: { name: true } },
      },
    }),
  ]);
  return { inReview, suggestions };
}
