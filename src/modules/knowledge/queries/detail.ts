// Página do artigo e artigos relacionados (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import type { ArticleScope } from "../domain/rules";
import { readableWhere } from "./search";

type Db = PrismaClient;

export async function getArticleBySlug(db: Db, slug: string) {
  return db.kbArticle.findUnique({
    where: { slug },
    include: {
      category: { select: { id: true, name: true } },
      type: { select: { id: true, name: true } },
      author: { select: { id: true, name: true } },
      tags: { select: { tag: { select: { name: true, displayName: true } } } },
    },
  });
}

export type RelatedArticle = { slug: string; title: string; summary: string; categoryName: string; shared: number };

/** Publicados legíveis na mesma categoria ou com tags em comum; tags em comum pesam mais. */
export async function getRelatedArticles(
  db: Db,
  scope: ArticleScope,
  article: { id: number; categoryId: number; tags: { tag: { name: string } }[] },
  limit = 5,
): Promise<RelatedArticle[]> {
  const tagNames = article.tags.map((t) => t.tag.name);
  const candidates = await db.kbArticle.findMany({
    where: {
      AND: [
        readableWhere(scope),
        { status: "PUBLICADO", id: { not: article.id } },
        { OR: [{ categoryId: article.categoryId }, ...(tagNames.length > 0 ? [{ tags: { some: { tag: { name: { in: tagNames } } } } }] : [])] },
      ],
    },
    take: 60,
    orderBy: [{ viewCount: "desc" }, { id: "asc" }],
    select: {
      slug: true,
      title: true,
      summary: true,
      categoryId: true,
      viewCount: true,
      category: { select: { name: true } },
      tags: { select: { tag: { select: { name: true } } } },
    },
  });
  return candidates
    .map((c) => {
      const shared = c.tags.filter((t) => tagNames.includes(t.tag.name)).length;
      return { c, shared, score: shared * 3 + (c.categoryId === article.categoryId ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || b.c.viewCount - a.c.viewCount)
    .slice(0, limit)
    .map(({ c, shared }) => ({ slug: c.slug, title: c.title, summary: c.summary, categoryName: c.category.name, shared }));
}
