// Conferência da Base de Conhecimento (somente leitura): versões, status, avaliações e sugestões.
import type { PrismaClient } from "@/generated/prisma/client";

export type KnowledgeIntegrity = {
  /** false quando o banco ainda não recebeu as migrations da Base (nada a conferir). */
  installed: boolean;
  articles: number;
  versions: number;
  ratings: number;
  suggestions: number;
  problems: { name: string; problems: string[] }[];
};

export async function checkKnowledgeIntegrity(db: PrismaClient): Promise<KnowledgeIntegrity> {
  const [table] = await db.$queryRaw<{ found: string | null }[]>`SELECT to_regclass('public.base_artigos')::text AS found`;
  if (!table?.found) return { installed: false, articles: 0, versions: 0, ratings: 0, suggestions: 0, problems: [] };

  const articles = await db.kbArticle.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      content: true,
      status: true,
      authorId: true,
      currentVersion: true,
      publishedAt: true,
      archivedAt: true,
      viewCount: true,
      versions: { orderBy: { number: "asc" }, select: { number: true, title: true, summary: true, content: true } },
      ratings: { select: { userId: true } },
      suggestions: { select: { status: true, baseVersion: true } },
    },
  });

  let versions = 0;
  let ratings = 0;
  let suggestions = 0;
  const problems: { name: string; problems: string[] }[] = [];
  for (const a of articles) {
    versions += a.versions.length;
    ratings += a.ratings.length;
    suggestions += a.suggestions.length;
    const found: string[] = [];

    if (a.versions.length === 0) {
      // A versão 1 nasce na primeira publicação: sem publicação, sem versão.
      if (a.publishedAt) found.push("publicado alguma vez, mas sem nenhuma versão");
      if (a.ratings.length > 0) found.push("tem avaliações mas nunca foi publicado");
      if (a.suggestions.length > 0) found.push("tem sugestões mas nunca foi publicado");
    } else {
      if (!a.publishedAt) found.push("tem versões mas não tem data de publicação");
      a.versions.forEach((v, i) => {
        if (v.number !== i + 1) found.push(`versões fora de sequência: esperava ${i + 1}, achou ${v.number}`);
      });
      if (a.versions.at(-1)?.number !== a.currentVersion) found.push(`versão atual ${a.currentVersion}, última gravada ${a.versions.at(-1)?.number}`);
      const last = a.versions.at(-1);
      if (last && (last.title !== a.title || last.summary !== a.summary || last.content !== a.content)) {
        found.push("o texto do artigo não confere com a última versão");
      }
    }
    if (a.status === "PUBLICADO" && !a.publishedAt) found.push("publicado sem data de publicação");
    if (a.status === "ARQUIVADO" && !a.archivedAt) found.push("arquivado sem data de arquivamento");
    if (a.status !== "ARQUIVADO" && a.archivedAt) found.push("tem data de arquivamento mas não está arquivado");
    if (a.viewCount < 0) found.push("contagem de consultas negativa");
    if (a.ratings.some((r) => r.userId === a.authorId)) found.push("o autor avaliou o próprio artigo");
    for (const s of a.suggestions) {
      if (s.baseVersion > a.currentVersion) found.push(`sugestão baseada na versão ${s.baseVersion}, que não existe`);
    }
    if (found.length > 0) problems.push({ name: a.slug, problems: found });
  }
  return { installed: true, articles: articles.length, versions, ratings, suggestions, problems };
}
