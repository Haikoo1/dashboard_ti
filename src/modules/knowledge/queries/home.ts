// Dados da página inicial da Base de Conhecimento (somente leitura).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { KbArticleStatus } from "@/generated/prisma/enums";
import type { ArticleScope } from "../domain/rules";

type Db = PrismaClient;

/** Artigos publicados que o escopo do usuário pode ler. */
export function publishedWhere(scope: ArticleScope): Prisma.KbArticleWhereInput {
  if (scope.kind === "all") return { status: "PUBLICADO" };
  return { status: "PUBLICADO", visibility: { in: scope.publishedVisibilities } };
}

export type ArticleCard = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  categoryName: string;
  typeName: string;
  publishedAt: Date | null;
  updatedAt: Date;
  viewCount: number;
};

const CARD = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  publishedAt: true,
  updatedAt: true,
  viewCount: true,
  category: { select: { name: true } },
  type: { select: { name: true } },
} satisfies Prisma.KbArticleSelect;

type CardRow = Prisma.KbArticleGetPayload<{ select: typeof CARD }>;
const toCard = (a: CardRow): ArticleCard => ({
  id: a.id,
  slug: a.slug,
  title: a.title,
  summary: a.summary,
  categoryName: a.category.name,
  typeName: a.type.name,
  publishedAt: a.publishedAt,
  updatedAt: a.updatedAt,
  viewCount: a.viewCount,
});

export type InProgressArticle = { id: number; slug: string; title: string; status: KbArticleStatus; authorName: string; updatedAt: Date };

export type KnowledgeHome = {
  inProgress: InProgressArticle[];
  total: number;
  categories: { id: number; name: string; description: string | null; articles: number }[];
  featured: ArticleCard[];
  recent: ArticleCard[];
  mostViewed: ArticleCard[];
  updated: ArticleCard[];
};

export async function getKnowledgeHome(db: Db, scope: ArticleScope): Promise<KnowledgeHome> {
  const where = publishedWhere(scope);
  const list = (extra: Prisma.KbArticleWhereInput, orderBy: Prisma.KbArticleOrderByWithRelationInput[], take: number) =>
    db.kbArticle.findMany({ where: { AND: [where, extra] }, orderBy, take, select: CARD });

  // Rascunhos e artigos em revisão: o administrador vê todos; o técnico, os próprios.
  const draftWhere: Prisma.KbArticleWhereInput | null =
    scope.kind === "all" ? { status: { in: ["RASCUNHO", "EM_REVISAO"] } } : scope.ownAuthorId !== null ? { status: { in: ["RASCUNHO", "EM_REVISAO"] }, authorId: scope.ownAuthorId } : null;

  const [total, categories, featured, recent, mostViewed, updated, inProgress] = await Promise.all([
    db.kbArticle.count({ where }),
    db.kbCategory.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, description: true, _count: { select: { articles: { where } } } },
    }),
    list({ featured: true }, [{ publishedAt: "desc" }, { id: "desc" }], 4),
    list({}, [{ publishedAt: "desc" }, { id: "desc" }], 5),
    list({ viewCount: { gt: 0 } }, [{ viewCount: "desc" }, { id: "desc" }], 5),
    // "Atualizados": publicados que tiveram revisão depois da publicação.
    list({ currentVersion: { gt: 1 } }, [{ updatedAt: "desc" }, { id: "desc" }], 5),
    draftWhere
      ? db.kbArticle.findMany({
          where: draftWhere,
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: 10,
          select: { id: true, slug: true, title: true, status: true, updatedAt: true, author: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  return {
    inProgress: inProgress.map((a) => ({ id: a.id, slug: a.slug, title: a.title, status: a.status, authorName: a.author.name, updatedAt: a.updatedAt })),
    total,
    categories: categories.map((c) => ({ id: c.id, name: c.name, description: c.description, articles: c._count.articles })),
    featured: featured.map(toCard),
    recent: recent.map(toCard),
    mostViewed: mostViewed.map(toCard),
    updated: updated.map(toCard),
  };
}
