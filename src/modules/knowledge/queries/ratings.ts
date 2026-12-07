// Avaliações "Foi útil?" e indicadores (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import { MIN_VOTES_FOR_RANKING, helpfulPercent, needsAttention, totalVotes, type RatingCount } from "../domain/ratings";
import type { ArticleScope } from "../domain/rules";
import { publishedWhere } from "./home";

type Db = PrismaClient;

export type ArticleRating = RatingCount & { mine: { helpful: boolean; reason: string | null } | null };

export async function getArticleRating(db: Db, articleId: number, viewerId: number): Promise<ArticleRating> {
  const [groups, mine] = await Promise.all([
    db.kbRating.groupBy({ by: ["helpful"], where: { articleId }, _count: { _all: true } }),
    db.kbRating.findUnique({ where: { articleId_userId: { articleId, userId: viewerId } }, select: { helpful: true, reason: true } }),
  ]);
  const count = (helpful: boolean) => groups.find((g) => g.helpful === helpful)?._count._all ?? 0;
  return { helpful: count(true), notHelpful: count(false), mine };
}

export type RatedArticle = { id: number; slug: string; title: string; helpful: number; notHelpful: number; percent: number };

export type RatingIndicators = {
  votes: number;
  percent: number | null;
  rated: number;
  unrated: number;
  best: RatedArticle[];
  attention: RatedArticle[];
  recentReasons: { articleSlug: string; articleTitle: string; reason: string; createdAt: Date }[];
};

export async function getRatingIndicators(db: Db, scope: ArticleScope, limit = 5): Promise<RatingIndicators> {
  const where = publishedWhere(scope);
  const [groups, publishedTotal, reasons] = await Promise.all([
    db.kbRating.groupBy({ by: ["articleId", "helpful"], where: { article: where }, _count: { _all: true } }),
    db.kbArticle.count({ where }),
    db.kbRating.findMany({
      where: { helpful: false, reason: { not: null }, article: where },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: limit,
      select: { reason: true, updatedAt: true, article: { select: { slug: true, title: true } } },
    }),
  ]);

  const byArticle = new Map<number, RatingCount>();
  for (const g of groups) {
    const entry = byArticle.get(g.articleId) ?? { helpful: 0, notHelpful: 0 };
    if (g.helpful) entry.helpful = g._count._all;
    else entry.notHelpful = g._count._all;
    byArticle.set(g.articleId, entry);
  }

  const all: RatingCount = { helpful: 0, notHelpful: 0 };
  for (const c of byArticle.values()) {
    all.helpful += c.helpful;
    all.notHelpful += c.notHelpful;
  }

  const ranked = [...byArticle.entries()].filter(([, c]) => totalVotes(c) >= MIN_VOTES_FOR_RANKING);
  const bestIds = ranked
    .filter(([, c]) => !needsAttention(c))
    .sort((a, b) => (helpfulPercent(b[1]) ?? 0) - (helpfulPercent(a[1]) ?? 0) || totalVotes(b[1]) - totalVotes(a[1]) || a[0] - b[0])
    .slice(0, limit);
  const attentionIds = ranked
    .filter(([, c]) => needsAttention(c))
    .sort((a, b) => (helpfulPercent(a[1]) ?? 0) - (helpfulPercent(b[1]) ?? 0) || totalVotes(b[1]) - totalVotes(a[1]) || a[0] - b[0])
    .slice(0, limit);

  const wanted = [...bestIds, ...attentionIds].map(([id]) => id);
  const articles = wanted.length > 0 ? await db.kbArticle.findMany({ where: { id: { in: wanted } }, select: { id: true, slug: true, title: true } }) : [];
  const info = new Map(articles.map((a) => [a.id, a]));
  const toRated = ([id, c]: [number, RatingCount]): RatedArticle | null => {
    const a = info.get(id);
    return a ? { id, slug: a.slug, title: a.title, helpful: c.helpful, notHelpful: c.notHelpful, percent: helpfulPercent(c) ?? 0 } : null;
  };
  const nonNull = (r: RatedArticle | null): r is RatedArticle => r !== null;

  return {
    votes: totalVotes(all),
    percent: helpfulPercent(all),
    rated: byArticle.size,
    unrated: Math.max(0, publishedTotal - byArticle.size),
    best: bestIds.map(toRated).filter(nonNull),
    attention: attentionIds.map(toRated).filter(nonNull),
    recentReasons: reasons.flatMap((r) => (r.reason ? [{ articleSlug: r.article.slug, articleTitle: r.article.title, reason: r.reason, createdAt: r.updatedAt }] : [])),
  };
}
