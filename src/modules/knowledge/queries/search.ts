// Pesquisa e listagem de artigos (somente leitura), no PostgreSQL, sem motor externo.
//
// Cada termo da pesquisa precisa aparecer em algum campo (título, palavras-chave, tags,
// categoria, resumo ou conteúdo), sem diferença de acento ou maiúsculas. O texto completo
// usa o dicionário "portuguese" (configurar casa com configurando) e a similaridade de
// trigramas tolera erro de digitação no título. A relevância soma os pesos dos campos.
// A visibilidade é aplicada aqui, no SQL: ninguém recebe um artigo que não pode ler.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { KbArticleStatus, KbVisibility } from "@/generated/prisma/enums";
import { escapeLike, searchTerms } from "@/lib/search-text";
import { addZonedDays, parseIsoDate, zonedMidnight } from "@/lib/time-zone";
import type { ArticleScope } from "../domain/rules";
import { ARTICLES_PAGE_SIZE, ARTICLE_WEIGHTS, effectiveSort, type ArticleFilters } from "../domain/search";

type Db = PrismaClient;
const sql = Prisma.sql;

export type ArticleResult = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  status: KbArticleStatus;
  categoryName: string;
  typeName: string;
  authorName: string;
  tags: string[];
  publishedAt: Date | null;
  updatedAt: Date;
  viewCount: number;
  score: number;
};

export type ArticleSearchResult = {
  items: ArticleResult[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  terms: string[];
};

/** Mesmo texto que o índice GIN (base_artigos_busca_idx) usa: precisa ficar idêntico a ele. */
const DOCUMENT = sql`(
  setweight(to_tsvector('portuguese', base_normaliza(a.titulo)), 'A') ||
  setweight(to_tsvector('portuguese', base_normaliza(coalesce(a.palavras_chave, ''))), 'B') ||
  setweight(to_tsvector('portuguese', base_normaliza(a.resumo)), 'C') ||
  setweight(to_tsvector('portuguese', base_normaliza(a.conteudo)), 'D')
)`;

/** "wi-fi" vira "wi:* & fi:*" (prefixo em cada palavra). Vazio se o termo só tiver símbolos. */
export function tsPrefixQuery(term: string): string | null {
  const words = term.split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  return words.length > 0 ? words.map((w) => `${w}:*`).join(" & ") : null;
}

const literalList = (values: readonly string[]) => Prisma.raw(values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", "));

function scopeCondition(scope: ArticleScope): Prisma.Sql {
  if (scope.kind === "all") return sql`TRUE`;
  const visibilities: readonly KbVisibility[] = scope.publishedVisibilities;
  const published = sql`(a.status = 'PUBLICADO' AND a.visibilidade IN (${literalList(visibilities)}))`;
  if (scope.ownAuthorId === null) return published;
  return sql`(${published} OR (a.autor_id = ${scope.ownAuthorId} AND a.status IN ('RASCUNHO', 'EM_REVISAO')))`;
}

function orderBy(sort: ReturnType<typeof effectiveSort>): Prisma.Sql {
  switch (sort) {
    case "relevancia":
      return sql`score DESC, a.publicado_em DESC NULLS LAST, a.id DESC`;
    case "atualizados":
      return sql`a.atualizado_em DESC, a.id DESC`;
    case "consultas":
      return sql`a.consultas DESC, a.id DESC`;
    case "titulo":
      return sql`base_normaliza(a.titulo) ASC, a.id ASC`;
    default:
      return sql`coalesce(a.publicado_em, a.criado_em) DESC, a.id DESC`;
  }
}

export async function searchArticles(
  db: Db,
  scope: ArticleScope,
  filters: ArticleFilters,
  opts: { pageSize?: number } = {},
): Promise<ArticleSearchResult> {
  const pageSize = opts.pageSize ?? ARTICLES_PAGE_SIZE;
  const terms = filters.q ? searchTerms(filters.q) : [];

  const and: Prisma.Sql[] = [scopeCondition(scope), sql`a.status = ${Prisma.raw(`'${filters.status ?? "PUBLICADO"}'`)}::status_artigo`];
  const scoreParts: Prisma.Sql[] = [];

  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    const query = tsPrefixQuery(term);
    const title = sql`base_normaliza(a.titulo) LIKE ${like}`;
    const keywords = sql`base_normaliza(coalesce(a.palavras_chave, '')) LIKE ${like}`;
    const tag = sql`EXISTS (SELECT 1 FROM base_artigo_tags x JOIN base_tags g ON g.id = x.tag_id
      WHERE x.artigo_id = a.id AND (g.nome LIKE ${like} OR base_normaliza(g.nome_exibicao) LIKE ${like}))`;
    const category = sql`base_normaliza(c.nome) LIKE ${like}`;
    const summary = sql`base_normaliza(a.resumo) LIKE ${like}`;
    const text = query ? sql`${DOCUMENT} @@ to_tsquery('portuguese', ${query})` : sql`FALSE`;
    const similar = term.length >= 6 ? sql`word_similarity(${term}, base_normaliza(a.titulo)) >= 0.7` : sql`FALSE`;
    const matches = [title, keywords, tag, category, summary, text, similar];
    and.push(sql`(${Prisma.join(matches, " OR ")})`);
    const W = ARTICLE_WEIGHTS;
    scoreParts.push(
      sql`CASE WHEN ${title} THEN ${W.title} ELSE 0 END`,
      sql`CASE WHEN ${keywords} THEN ${W.keywords} ELSE 0 END`,
      sql`CASE WHEN ${tag} THEN ${W.tag} ELSE 0 END`,
      sql`CASE WHEN ${category} THEN ${W.category} ELSE 0 END`,
      sql`CASE WHEN ${summary} THEN ${W.summary} ELSE 0 END`,
      sql`CASE WHEN ${text} THEN ${W.content} ELSE 0 END`,
      sql`CASE WHEN ${similar} THEN ${W.similar} ELSE 0 END`,
    );
  }

  if (filters.categoryId) and.push(sql`a.categoria_id = ${filters.categoryId}`);
  if (filters.typeId) and.push(sql`a.tipo_id = ${filters.typeId}`);
  if (filters.authorId) and.push(sql`a.autor_id = ${filters.authorId}`);
  if (filters.tag) {
    and.push(sql`EXISTS (SELECT 1 FROM base_artigo_tags x JOIN base_tags g ON g.id = x.tag_id WHERE x.artigo_id = a.id AND g.nome = ${filters.tag})`);
  }
  const from = filters.updatedFrom ? parseIsoDate(filters.updatedFrom) : null;
  const to = filters.updatedTo ? parseIsoDate(filters.updatedTo) : null;
  if (from) and.push(sql`a.atualizado_em >= ${zonedMidnight(from)}::timestamptz`);
  if (to) and.push(sql`a.atualizado_em < ${addZonedDays(zonedMidnight(to), 1)}::timestamptz`);

  const score = scoreParts.length > 0 ? Prisma.join(scoreParts, " + ") : sql`0`;
  const query = sql`
    SELECT a.id, (${score})::int AS score, COUNT(*) OVER ()::int AS total
    FROM base_artigos a
    JOIN base_categorias c ON c.id = a.categoria_id
    WHERE ${Prisma.join(and, " AND ")}
    ORDER BY ${orderBy(effectiveSort(filters))}`;

  const pageOf = (page: number) =>
    db.$queryRaw<{ id: number; score: number; total: number }[]>(sql`${query} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  let rows = await pageOf(filters.page);
  let total = rows[0]?.total ?? 0;
  if (rows.length === 0 && filters.page > 1) {
    // Página além do fim: volta para a última que existe.
    const all = await db.$queryRaw<{ total: number }[]>(sql`SELECT COUNT(*)::int AS total FROM (${query}) q`);
    total = all[0]?.total ?? 0;
    rows = total > 0 ? await pageOf(Math.ceil(total / pageSize)) : [];
  }
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, pageCount);

  const articles = await db.kbArticle.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      status: true,
      publishedAt: true,
      updatedAt: true,
      viewCount: true,
      category: { select: { name: true } },
      type: { select: { name: true } },
      author: { select: { name: true } },
      tags: { select: { tag: { select: { displayName: true } } } },
    },
  });
  const byId = new Map(articles.map((a) => [a.id, a]));
  const items = rows.flatMap((r) => {
    const a = byId.get(r.id);
    if (!a) return [];
    return [
      {
        id: a.id,
        slug: a.slug,
        title: a.title,
        summary: a.summary,
        status: a.status,
        categoryName: a.category.name,
        typeName: a.type.name,
        authorName: a.author.name,
        tags: a.tags.map((t) => t.tag.displayName).sort((x, y) => x.localeCompare(y, "pt-BR")),
        publishedAt: a.publishedAt,
        updatedAt: a.updatedAt,
        viewCount: a.viewCount,
        score: r.score,
      },
    ];
  });
  return { items, total, page, pageCount, pageSize, terms };
}

/** Artigos que o escopo pode ler: publicados visíveis e, para a equipe, os próprios rascunhos e revisões. */
export function readableWhere(scope: ArticleScope): Prisma.KbArticleWhereInput {
  if (scope.kind === "all") return {};
  const published: Prisma.KbArticleWhereInput = { status: "PUBLICADO", visibility: { in: scope.publishedVisibilities } };
  if (scope.ownAuthorId === null) return published;
  return { OR: [published, { authorId: scope.ownAuthorId, status: { in: ["RASCUNHO", "EM_REVISAO"] } }] };
}

/** Opções dos filtros: só o que existe em artigos que o usuário pode ler. */
export async function getSearchChoices(db: Db, scope: ArticleScope) {
  const readable = readableWhere(scope);
  const [categories, types, tags, authors] = await Promise.all([
    db.kbCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.kbType.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.kbTag.findMany({ where: { active: true, articles: { some: { article: readable } } }, orderBy: { displayName: "asc" }, select: { name: true, displayName: true } }),
    db.user.findMany({ where: { kbArticles: { some: readable } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { categories, types, tags, authors };
}
