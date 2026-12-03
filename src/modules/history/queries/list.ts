// Consulta histórica de PRs (somente leitura).
//
// Feita em SQL (com parâmetros, nunca texto concatenado) porque precisa de
// informações que vêm do histórico, por PR: o último responsável registrado,
// se o PR foi reaberto e quantas atribuições teve. A paginação e a ordenação
// também acontecem no banco.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { TicketStatus } from "@/generated/prisma/enums";
import { addZonedDays, parseIsoDate, zonedMidnight } from "@/lib/time-zone";
import { CLOSED_GROUP, HISTORY_PAGE_SIZE, type HistoryFilters } from "../domain/filters";
import { SQL_ACCENTS, escapeLike, searchTerms } from "../domain/text";

type Db = PrismaClient;
const sql = Prisma.sql;

export type HistoryListItem = {
  id: number;
  number: string;
  title: string;
  status: TicketStatus;
  requesterName: string;
  sectorName: string;
  categoryName: string;
  priority: { name: string; color: string; level: number };
  /** Responsável atual; se não houver, o último registrado no histórico ("current" = false). */
  assignee: { name: string; current: boolean } | null;
  openedAt: Date;
  /** Data do encerramento (conclusão ou cancelamento). */
  closedAt: Date | null;
  /** Da abertura até a conclusão (a última, se o PR foi reaberto). Só para concluídos. */
  resolutionMinutes: number | null;
  reopened: boolean;
  /** Quantas vezes um responsável foi atribuído (inclui trocas). */
  assignments: number;
};

export type HistorySummary = {
  total: number;
  concluded: number;
  cancelled: number;
  reopened: number;
  /** Média do tempo de resolução dos concluídos do resultado (null se nenhum). */
  avgResolutionMinutes: number | null;
};

export type HistoryListResult = {
  items: HistoryListItem[];
  summary: HistorySummary;
  page: number;
  pageCount: number;
  pageSize: number;
};

/** Tabelas e colunas calculadas comuns à listagem e ao resumo. */
const FROM = sql`
  FROM prs p
  JOIN usuarios s ON s.id = p.solicitante_id
  JOIN setores st ON st.id = p.setor_id
  JOIN categorias c ON c.id = p.categoria_id
  JOIN prioridades pr ON pr.id = p.prioridade_id
  LEFT JOIN LATERAL (
    SELECT e.responsavel_novo_id AS id
    FROM pr_eventos e
    WHERE e.pr_id = p.id AND e.tipo = 'ATRIBUIDO' AND e.responsavel_novo_id IS NOT NULL
    ORDER BY e.criado_em DESC, e.id DESC
    LIMIT 1
  ) ult ON true
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE e.tipo = 'ATRIBUIDO' AND e.responsavel_novo_id IS NOT NULL)::int AS atribuicoes,
      BOOL_OR(e.tipo = 'STATUS_ALTERADO' AND e.status_anterior = 'CONCLUIDO') AS reaberto
    FROM pr_eventos e
    WHERE e.pr_id = p.id
  ) hist ON true
  LEFT JOIN usuarios r ON r.id = COALESCE(p.responsavel_id, ult.id)`;

/** Minutos da abertura à conclusão, só para PRs concluídos. */
const RESOLUTION = sql`CASE WHEN p.status = 'CONCLUIDO' THEN EXTRACT(EPOCH FROM (p.encerrado_em - p.aberto_em)) / 60 END`;

/** @param opts.pageSize tamanho da página (padrão: o da tela; a exportação usa um maior). */
export async function listHistory(db: Db, filters: HistoryFilters, opts: { pageSize?: number } = {}): Promise<HistoryListResult> {
  const pageSize = opts.pageSize ?? HISTORY_PAGE_SIZE;
  const where = buildWhere(filters);
  const [summaryRow] = await db.$queryRaw<
    { total: number; concluded: number; cancelled: number; reopened: number; avg: number | null }[]
  >(sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE p.status = 'CONCLUIDO')::int AS concluded,
      COUNT(*) FILTER (WHERE p.status = 'CANCELADO')::int AS cancelled,
      COUNT(*) FILTER (WHERE hist.reaberto)::int AS reopened,
      AVG(${RESOLUTION})::float8 AS avg
    ${FROM}
    ${where}`);

  const total = summaryRow.total;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, pageCount);

  const rows = await db.$queryRaw<
    {
      id: number;
      number: string;
      title: string;
      status: TicketStatus;
      requester: string;
      sector: string;
      category: string;
      priority: string;
      color: string;
      level: number;
      assignee: string | null;
      assigneeCurrent: boolean;
      openedAt: Date;
      closedAt: Date | null;
      resolution: number | null;
      reopened: boolean | null;
      assignments: number | null;
    }[]
  >(sql`
    SELECT
      p.id, p.numero AS number, p.titulo AS title, p.status,
      s.nome AS requester, st.nome AS sector, c.nome AS category,
      pr.nome AS priority, pr.cor AS color, pr.nivel AS level,
      r.nome AS assignee, (p.responsavel_id IS NOT NULL) AS "assigneeCurrent",
      p.aberto_em AS "openedAt", p.encerrado_em AS "closedAt",
      (${RESOLUTION})::float8 AS resolution,
      hist.reaberto AS reopened, hist.atribuicoes AS assignments
    ${FROM}
    ${where}
    ${orderBy(filters)}
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);

  return {
    items: rows.map((r) => ({
      id: r.id,
      number: r.number,
      title: r.title,
      status: r.status,
      requesterName: r.requester,
      sectorName: r.sector,
      categoryName: r.category,
      priority: { name: r.priority, color: r.color, level: r.level },
      assignee: r.assignee === null ? null : { name: r.assignee, current: r.assigneeCurrent },
      openedAt: r.openedAt,
      closedAt: r.closedAt,
      resolutionMinutes: r.resolution === null ? null : Math.round(r.resolution),
      reopened: r.reopened === true,
      assignments: r.assignments ?? 0,
    })),
    summary: {
      total,
      concluded: summaryRow.concluded,
      cancelled: summaryRow.cancelled,
      reopened: summaryRow.reopened,
      avgResolutionMinutes: summaryRow.avg === null ? null : Math.round(summaryRow.avg),
    },
    page,
    pageCount,
    pageSize,
  };
}

/** Texto sem acentos e em minúsculas, no SQL (mesma tradução de normalizeText). */
function normalized(column: Prisma.Sql) {
  return sql`translate(lower(${column}), ${SQL_ACCENTS.from}, ${SQL_ACCENTS.to})`;
}

function buildWhere(f: HistoryFilters): Prisma.Sql {
  const and: Prisma.Sql[] = [];

  if (f.q) {
    // Todos os termos precisam aparecer (em qualquer um dos campos escolhidos).
    for (const term of searchTerms(f.q)) {
      const like = `%${escapeLike(term)}%`;
      const number = sql`lower(p.numero) LIKE ${like}`;
      const title = sql`${normalized(sql`p.titulo`)} LIKE ${like}`;
      const requester = sql`${normalized(sql`s.nome`)} LIKE ${like}`;
      const options = { numero: [number], titulo: [title], solicitante: [requester], tudo: [number, title, requester] }[f.field];
      and.push(sql`(${Prisma.join(options, " OR ")})`);
    }
  }

  if (f.status === CLOSED_GROUP) and.push(sql`p.status IN ('CONCLUIDO', 'CANCELADO')`);
  else if (f.status) and.push(sql`p.status = ${f.status}::status_pr`);
  if (f.priorityId) and.push(sql`p.prioridade_id = ${f.priorityId}`);
  if (f.categoryId) and.push(sql`p.categoria_id = ${f.categoryId}`);
  if (f.sectorId) and.push(sql`p.setor_id = ${f.sectorId}`);
  if (f.assigneeId) and.push(sql`COALESCE(p.responsavel_id, ult.id) = ${f.assigneeId}`);
  if (f.reopened) and.push(sql`hist.reaberto`);
  if (f.multipleAssignees) and.push(sql`hist.atribuicoes > 1`);

  const opened = dayRange(f.openedFrom, f.openedTo);
  if (opened.from) and.push(sql`p.aberto_em >= ${opened.from}::timestamptz`);
  if (opened.to) and.push(sql`p.aberto_em < ${opened.to}::timestamptz`);
  const closed = dayRange(f.closedFrom, f.closedTo);
  if (closed.from) and.push(sql`p.encerrado_em >= ${closed.from}::timestamptz`);
  if (closed.to) and.push(sql`p.encerrado_em < ${closed.to}::timestamptz`);

  return and.length > 0 ? sql`WHERE ${Prisma.join(and, " AND ")}` : Prisma.empty;
}

function orderBy(f: HistoryFilters): Prisma.Sql {
  const dir = f.direction === "asc" ? sql`ASC` : sql`DESC`;
  switch (f.sort) {
    case "encerramento":
      return sql`ORDER BY p.encerrado_em ${dir} NULLS LAST, p.id ${dir}`;
    case "numero":
      // PR-AAAA-NNNN: ano e sequência como números (a sequência pode passar de 4 dígitos).
      return sql`ORDER BY substring(p.numero FROM 4 FOR 4)::int ${dir}, substring(p.numero FROM 9)::int ${dir}`;
    case "prioridade":
      return sql`ORDER BY pr.nivel ${dir}, p.aberto_em DESC, p.id DESC`;
    case "resolucao":
      return sql`ORDER BY ${RESOLUTION} ${dir} NULLS LAST, p.id ${dir}`;
    default:
      return sql`ORDER BY p.aberto_em ${dir}, p.id ${dir}`;
  }
}

/** Dias inteiros no horário de Brasília: [00:00 do primeiro dia, 00:00 do dia seguinte ao último). */
function dayRange(from?: string, to?: string): { from: Date | null; to: Date | null } {
  const start = from ? parseIsoDate(from) : null;
  const end = to ? parseIsoDate(to) : null;
  return {
    from: start ? zonedMidnight(start) : null,
    to: end ? addZonedDays(zonedMidnight(end), 1) : null,
  };
}
