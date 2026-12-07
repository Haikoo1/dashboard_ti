// Dados dos formulários e das listas de administração (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient;

/** Categorias e tipos ativos; o que o artigo já usa aparece mesmo se foi desativado depois. */
export async function getArticleChoices(db: Db, current?: { typeId: number; categoryId: number }) {
  const [types, categories, tags] = await Promise.all([
    db.kbType.findMany({
      where: { OR: [{ active: true }, ...(current ? [{ id: current.typeId }] : [])] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    db.kbCategory.findMany({
      where: { OR: [{ active: true }, ...(current ? [{ id: current.categoryId }] : [])] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    db.kbTag.findMany({ where: { active: true }, orderBy: { displayName: "asc" }, select: { displayName: true } }),
  ]);
  return { types, categories, tagSuggestions: tags.map((t) => t.displayName) };
}

export async function getArticleForEdit(db: Db, slug: string) {
  return db.kbArticle.findUnique({
    where: { slug },
    include: {
      tags: { include: { tag: { select: { displayName: true } } } },
      tickets: { select: { ticket: { select: { number: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
}

export async function listCategoriesAdmin(db: Db) {
  return db.kbCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, description: true, sortOrder: true, active: true, _count: { select: { articles: true } } },
  });
}

export async function listTypesAdmin(db: Db) {
  return db.kbType.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, sortOrder: true, active: true, _count: { select: { articles: true } } },
  });
}

export async function listTagsAdmin(db: Db) {
  return db.kbTag.findMany({
    orderBy: { displayName: "asc" },
    select: { id: true, name: true, displayName: true, active: true, _count: { select: { articles: true } } },
  });
}
