// Histórico de versões de um artigo (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";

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
