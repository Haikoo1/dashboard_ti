// Ligação entre artigos e PRs (somente leitura: o PR nunca é alterado pela Base de Conhecimento).
import type { PrismaClient } from "@/generated/prisma/client";
import type { ArticleScope } from "../domain/rules";
import type { SolutionSource } from "../domain/tickets";
import { readableWhere, searchArticles } from "./search";

type Db = PrismaClient;

/** PR concluído com a solução registrada, que serve de base para o rascunho. */
export type TicketSolution = SolutionSource & { id: number; categoryName: string; closedAt: Date };

/**
 * Lê o PR e a solução definitiva (a última conclusão). Só título, descrição e solução:
 * comentários, observações finais, solicitante e responsável não são lidos.
 * Devolve null se o PR não existe, não está concluído ou não tem solução.
 */
export async function getTicketSolution(db: Db, number: string): Promise<(Omit<TicketSolution, "closedOn">) | null> {
  const ticket = await db.ticket.findUnique({
    where: { number },
    select: {
      id: true,
      number: true,
      title: true,
      description: true,
      status: true,
      closedAt: true,
      category: { select: { name: true } },
      events: { where: { type: "STATUS_ALTERADO", toStatus: "CONCLUIDO" }, orderBy: { createdAt: "desc" }, take: 1, select: { detail: true } },
    },
  });
  const solution = ticket?.events[0]?.detail?.trim();
  if (!ticket || ticket.status !== "CONCLUIDO" || !ticket.closedAt || !solution) return null;
  return { id: ticket.id, number: ticket.number, title: ticket.title, description: ticket.description, solution, closedAt: ticket.closedAt, categoryName: ticket.category.name };
}

export type LinkedArticle = { slug: string; title: string; status: string; origin: "MANUAL" | "SOLUCAO"; categoryName: string };

/** Artigos vinculados a um PR que o usuário pode ler. */
export async function getTicketArticles(db: Db, scope: ArticleScope, ticketId: number): Promise<LinkedArticle[]> {
  const links = await db.kbArticleTicket.findMany({
    where: { ticketId, article: readableWhere(scope) },
    orderBy: { createdAt: "asc" },
    select: { origin: true, article: { select: { slug: true, title: true, status: true, category: { select: { name: true } } } } },
  });
  return links.map((l) => ({ slug: l.article.slug, title: l.article.title, status: l.article.status, origin: l.origin, categoryName: l.article.category.name }));
}

/** Artigos publicados parecidos com o assunto do PR (pesquisa pelo título), fora os já vinculados. */
export async function suggestArticlesForTicket(db: Db, scope: ArticleScope, title: string, excludeSlugs: string[], limit = 3) {
  const result = await searchArticles(db, scope, { q: title, page: 1, sort: "relevancia" }, { pageSize: limit + excludeSlugs.length });
  return result.items.filter((a) => !excludeSlugs.includes(a.slug)).slice(0, limit);
}

/** Vários PRs de uma vez (lista de soluções do Histórico): artigos já vinculados a cada um. */
export async function getArticlesByTickets(db: Db, scope: ArticleScope, ticketIds: number[]): Promise<Map<number, { slug: string; title: string }[]>> {
  const map = new Map<number, { slug: string; title: string }[]>();
  if (ticketIds.length === 0) return map;
  const links = await db.kbArticleTicket.findMany({
    where: { ticketId: { in: ticketIds }, article: readableWhere(scope) },
    orderBy: { createdAt: "asc" },
    select: { ticketId: true, article: { select: { slug: true, title: true } } },
  });
  for (const l of links) map.set(l.ticketId, [...(map.get(l.ticketId) ?? []), l.article]);
  return map;
}

/** PRs vinculados a um artigo (aparecem só para a equipe de TI). */
export async function getArticleTickets(db: Db, articleId: number) {
  const links = await db.kbArticleTicket.findMany({
    where: { articleId },
    orderBy: { createdAt: "asc" },
    select: { origin: true, ticket: { select: { number: true, title: true } } },
  });
  return links.map((l) => ({ number: l.ticket.number, title: l.ticket.title, origin: l.origin }));
}
