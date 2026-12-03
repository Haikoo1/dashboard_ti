// Pesquisa de soluções anteriores (somente leitura).
//
// Considera os PRs concluídos e TODAS as soluções registradas em cada um (um PR
// reaberto tem a solução que não resolveu e a definitiva). Cada termo precisa
// aparecer em algum campo; a relevância soma os pesos dos campos encontrados.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { addZonedDays, parseIsoDate, zonedMidnight } from "@/lib/time-zone";
import { SOLUTION_WEIGHTS, SOLUTIONS_PAGE_SIZE, type SolutionFilters } from "../domain/solutions";
import { SQL_ACCENTS, escapeLike, searchTerms } from "../domain/text";

type Db = PrismaClient;
const sql = Prisma.sql;

export type SolutionAttempt = { at: Date; actorName: string; solution: string; notes: string | null };

export type SolutionResult = {
  id: number;
  number: string;
  title: string;
  description: string;
  categoryName: string;
  sectorName: string;
  openedAt: Date;
  /** Conclusão definitiva (a última). */
  final: SolutionAttempt;
  /** Soluções anteriores, que não resolveram (o PR foi reaberto depois delas). */
  previous: SolutionAttempt[];
  resolutionMinutes: number;
  /** Relevância (0 quando não há pesquisa). */
  score: number;
};

export type SolutionSearchResult = {
  items: SolutionResult[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  terms: string[];
};

const norm = (column: Prisma.Sql) => sql`translate(lower(${column}), ${SQL_ACCENTS.from}, ${SQL_ACCENTS.to})`;

/** @param opts.pageSize tamanho da página (padrão: o da tela; a exportação usa um maior). */
export async function searchSolutions(db: Db, filters: SolutionFilters, opts: { pageSize?: number } = {}): Promise<SolutionSearchResult> {
  const pageSize = opts.pageSize ?? SOLUTIONS_PAGE_SIZE;
  const terms = filters.q ? searchTerms(filters.q) : [];

  const fields = {
    number: sql`lower(p.numero)`,
    solution: norm(sql`sol.texto`),
    title: norm(sql`p.titulo`),
    description: norm(sql`p.descricao`),
    category: norm(sql`c.nome`),
  };
  const and: Prisma.Sql[] = [sql`p.status = 'CONCLUIDO'`];
  const scoreParts: Prisma.Sql[] = [];
  for (const term of terms) {
    const like = `%${escapeLike(term)}%`;
    const matches = (Object.keys(fields) as (keyof typeof fields)[]).map((k) => ({ k, cond: sql`${fields[k]} LIKE ${like}` }));
    and.push(sql`(${Prisma.join(matches.map((m) => m.cond), " OR ")})`);
    for (const m of matches) scoreParts.push(sql`CASE WHEN ${m.cond} THEN ${SOLUTION_WEIGHTS[m.k]} ELSE 0 END`);
  }
  if (filters.categoryId) and.push(sql`p.categoria_id = ${filters.categoryId}`);
  const from = filters.closedFrom ? parseIsoDate(filters.closedFrom) : null;
  const to = filters.closedTo ? parseIsoDate(filters.closedTo) : null;
  if (from) and.push(sql`p.encerrado_em >= ${zonedMidnight(from)}::timestamptz`);
  if (to) and.push(sql`p.encerrado_em < ${addZonedDays(zonedMidnight(to), 1)}::timestamptz`);

  const score = scoreParts.length > 0 ? Prisma.join(scoreParts, " + ") : sql`0`;
  // "sol": texto de todas as soluções e observações registradas em cada PR.
  const query = sql`
    WITH sol AS (
      SELECT e.pr_id,
             string_agg(coalesce(e.detalhe, '') || ' ' || coalesce(e.observacoes, ''), ' ') AS texto
      FROM pr_eventos e
      WHERE e.tipo = 'STATUS_ALTERADO' AND e.status_novo = 'CONCLUIDO'
      GROUP BY e.pr_id
    )
    SELECT p.id, (${score})::int AS score, COUNT(*) OVER ()::int AS total
    FROM prs p
    JOIN sol ON sol.pr_id = p.id
    JOIN categorias c ON c.id = p.categoria_id
    WHERE ${Prisma.join(and, " AND ")}
    ORDER BY score DESC, p.encerrado_em DESC, p.id DESC`;

  // Total e página numa só consulta (janela COUNT(*) OVER ()).
  const pageOf = async (page: number) =>
    db.$queryRaw<{ id: number; score: number; total: number }[]>(
      sql`${query} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    );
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

  const ids = rows.map((r) => r.id);
  const [tickets, conclusions] = await Promise.all([
    db.ticket.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        number: true,
        title: true,
        description: true,
        openedAt: true,
        closedAt: true,
        category: { select: { name: true } },
        sector: { select: { name: true } },
      },
    }),
    db.ticketEvent.findMany({
      where: { ticketId: { in: ids }, type: "STATUS_ALTERADO", toStatus: "CONCLUIDO" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { ticketId: true, createdAt: true, detail: true, notes: true, actor: { select: { name: true } } },
    }),
  ]);
  const byId = new Map(tickets.map((t) => [t.id, t]));
  const attempts = Map.groupBy(
    conclusions.map((c) => ({ ticketId: c.ticketId, at: c.createdAt, actorName: c.actor.name, solution: c.detail ?? "", notes: c.notes })),
    (c) => c.ticketId,
  );

  const items = rows.flatMap((r) => {
    const t = byId.get(r.id);
    const list = attempts.get(r.id) ?? [];
    const final = list.at(-1);
    if (!t || !final || !t.closedAt) return [];
    return [
      {
        id: t.id,
        number: t.number,
        title: t.title,
        description: t.description,
        categoryName: t.category.name,
        sectorName: t.sector.name,
        openedAt: t.openedAt,
        final,
        previous: list.slice(0, -1),
        resolutionMinutes: Math.round((t.closedAt.getTime() - t.openedAt.getTime()) / 60_000),
        score: r.score,
      },
    ];
  });

  return { items, total, page, pageCount, pageSize: pageSize, terms };
}
