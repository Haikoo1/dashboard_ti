// Montagem dos relatórios do Histórico (dados → modelo neutro de relatório).
// Usa as MESMAS consultas das telas: o arquivo mostra o que a tela mostra.
import type { PrismaClient } from "@/generated/prisma/client";
import { formatDate, formatPercent } from "@/modules/dashboard/domain/format";
import { ROLE_LABEL } from "@/modules/people/domain";
import { TIMELINE_KIND_LABEL } from "@/modules/tickets/domain/timeline";
import { STATUS_LABEL } from "@/modules/tickets/status";
import { CLOSED_GROUP, HISTORY_SORT_LABEL, SEARCH_FIELD_LABEL, type HistoryFilters } from "../domain/filters";
import { formatMonth } from "../domain/recurrence";
import { RECURRENCE_PERIOD_LABEL, type RecurrenceFilters } from "../domain/recurrence-filters";
import { comparePeriods } from "../domain/stats-compare";
import { COMPARISON_LABEL, resolveComparison, resolveStatsPeriod, type StatsFilters } from "../domain/stats-period";
import { ASSIGNMENT_KIND_LABEL } from "../domain/trajectory";
import type { SolutionFilters } from "../domain/solutions";
import { getTicketHistory } from "../queries/detail";
import { listHistory } from "../queries/list";
import { getRecurrenceReport } from "../queries/recurrence";
import { searchSolutions } from "../queries/solutions";
import { getHistoryStats } from "../queries/stats";
import type { Comparison } from "@/modules/dashboard/domain/comparison";
import { toHours, type CellValue, type Report, type ReportColumn } from "./report";

type Db = PrismaClient;
type Viewer = { name: string; role: "ADMIN" | "TECNICO" | "SOLICITANTE" };

/** Máximo de linhas exportadas da listagem e das soluções (o arquivo avisa quando há mais). */
export const EXPORT_MAX_ROWS = 10_000;

const limitNote = (shown: number, total: number) =>
  total > shown ? `Exportados os primeiros ${shown.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} registros (limite da exportação). Use filtros para reduzir.` : undefined;

/** Nomes das opções usadas nos filtros (para descrever os filtros em texto). */
async function names(db: Db) {
  const [categories, sectors, priorities, users] = await Promise.all([
    db.category.findMany({ select: { id: true, name: true } }),
    db.sector.findMany({ select: { id: true, name: true } }),
    db.priority.findMany({ select: { id: true, name: true } }),
    db.user.findMany({ select: { id: true, name: true } }),
  ]);
  const map = (list: { id: number; name: string }[]) => (id?: number) => (id ? (list.find((x) => x.id === id)?.name ?? `#${id}`) : undefined);
  return { category: map(categories), sector: map(sectors), priority: map(priorities), user: map(users) };
}

const day = (iso?: string) => (iso ? iso.split("-").reverse().join("/") : undefined);
const range = (from?: string, to?: string) => (from || to ? `${day(from) ?? "início"} a ${day(to) ?? "hoje"}` : undefined);
const compact = (items: [string, string | undefined | false][]) =>
  items.filter((x): x is [string, string] => typeof x[1] === "string" && x[1] !== "").map(([label, value]) => ({ label, value }));

// ---------------------------------------------------------------------------
// Listagem filtrada (consulta)
// ---------------------------------------------------------------------------

export async function buildListReport(db: Db, filters: HistoryFilters, viewer: Viewer, now: Date): Promise<Report> {
  const [result, n] = await Promise.all([listHistory(db, { ...filters, page: 1 }, { pageSize: EXPORT_MAX_ROWS }), names(db)]);
  const columns: ReportColumn[] = [
    { key: "number", header: "Número", type: "text", width: 14 },
    { key: "title", header: "Título", type: "text", width: 36 },
    { key: "requester", header: "Solicitante", type: "text", width: 20 },
    { key: "sector", header: "Setor", type: "text", width: 16 },
    { key: "category", header: "Categoria", type: "text", width: 16 },
    { key: "priority", header: "Prioridade", type: "text", width: 10 },
    { key: "assignee", header: "Responsável (atual ou último)", type: "text", width: 20 },
    { key: "status", header: "Status", type: "text", width: 12 },
    { key: "openedAt", header: "Abertura", type: "datetime" },
    { key: "closedAt", header: "Encerramento", type: "datetime" },
    { key: "resolution", header: "Resolução (h)", type: "hours", width: 10 },
    { key: "reopened", header: "Reaberto", type: "text", width: 9 },
    { key: "assignments", header: "Atribuições", type: "integer", width: 10 },
  ];
  return {
    title: "Histórico de PRs: listagem",
    fileName: "historico-prs",
    generatedAt: now,
    generatedBy: viewer.name,
    period: range(filters.openedFrom, filters.openedTo) ? `Aberturas de ${range(filters.openedFrom, filters.openedTo)}` : undefined,
    filters: compact([
      ["Pesquisa", filters.q && `"${filters.q}" em ${SEARCH_FIELD_LABEL[filters.field].toLowerCase()}`],
      ["Status", filters.status && (filters.status === CLOSED_GROUP ? "Encerrados (concluídos e cancelados)" : STATUS_LABEL[filters.status])],
      ["Prioridade", n.priority(filters.priorityId)],
      ["Categoria", n.category(filters.categoryId)],
      ["Setor", n.sector(filters.sectorId)],
      ["Responsável (atual ou último)", n.user(filters.assigneeId)],
      ["Reabertos", filters.reopened && "Somente reabertos"],
      ["Atribuições", filters.multipleAssignees && "Somente com várias atribuições"],
      ["Abertura", range(filters.openedFrom, filters.openedTo)],
      ["Encerramento", range(filters.closedFrom, filters.closedTo)],
      ["Ordenação", `${HISTORY_SORT_LABEL[filters.sort]} (${filters.direction === "asc" ? "crescente" : "decrescente"})`],
    ]),
    sections: [
      {
        kind: "keyvalue",
        title: "Resumo do resultado",
        items: [
          { label: "PRs", value: result.summary.total, type: "integer" },
          { label: "Concluídos", value: result.summary.concluded, type: "integer" },
          { label: "Cancelados", value: result.summary.cancelled, type: "integer" },
          { label: "Reabertos", value: result.summary.reopened, type: "integer" },
          { label: "Tempo médio de resolução (h)", value: toHours(result.summary.avgResolutionMinutes), type: "hours" },
        ],
      },
      {
        kind: "table",
        title: "PRs",
        columns,
        note: limitNote(result.items.length, result.summary.total),
        rows: result.items.map((t) => ({
          number: t.number,
          title: t.title,
          requester: t.requesterName,
          sector: t.sectorName,
          category: t.categoryName,
          priority: t.priority.name,
          assignee: t.assignee ? `${t.assignee.name}${t.assignee.current ? "" : " (último)"}` : null,
          status: STATUS_LABEL[t.status],
          openedAt: t.openedAt,
          closedAt: t.closedAt,
          resolution: toHours(t.resolutionMinutes),
          reopened: t.reopened ? "Sim" : "Não",
          assignments: t.assignments,
        })),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Histórico individual de um PR (com a linha do tempo completa)
// ---------------------------------------------------------------------------

export async function buildTicketReport(db: Db, number: string, viewer: Viewer, now: Date): Promise<Report | null> {
  const h = await getTicketHistory(db, number, now, viewer);
  if (!h) return null;
  const d = h.detail;
  const edits = d.timeline.filter((e) => e.kind === "editado").flatMap((e) => e.changes);
  const originalDescription = edits.find((c) => c.label === "Descrição")?.from ?? null;
  const closure = h.outcome.closure;

  return {
    title: `Histórico do ${d.number}: ${d.title}`,
    fileName: `historico-${d.number}`,
    generatedAt: now,
    generatedBy: viewer.name,
    filters: [],
    sections: [
      {
        kind: "keyvalue",
        title: "Identificação e atendimento",
        items: [
          { label: "Número", value: d.number },
          { label: "Status atual", value: STATUS_LABEL[d.status] },
          { label: "Solicitante", value: d.requester.name },
          { label: "Setor de origem", value: d.sector },
          { label: "Categoria", value: d.category },
          { label: "Impressora", value: d.printer?.name ?? null },
          { label: "Prioridade atual", value: d.priority.name },
          { label: "Prioridade original", value: h.priorities.original.name },
          { label: "Responsável inicial", value: h.assignments.initial },
          { label: d.assignee ? "Responsável atual" : "Último responsável", value: h.assignments.last },
          { label: "Transferências", value: h.assignments.transfers, type: "integer" },
          { label: "Abertura", value: d.openedAt, type: "datetime" },
          { label: "Primeira resposta", value: d.firstResponseAt, type: "datetime" },
          { label: "Prazo original de resolução", value: h.priorities.originalDueAt, type: "datetime" },
          { label: "Prazo atual de resolução", value: d.dueAt, type: "datetime" },
          { label: "Encerramento", value: d.closedAt, type: "datetime" },
          { label: d.closedAt ? "Atendimento total (h)" : "Em aberto há (h)", value: toHours(d.elapsedMinutes), type: "hours" },
          { label: "Tempo de resolução (h)", value: toHours(h.resolutionMinutes), type: "hours" },
          { label: "Tempo pendente (h)", value: toHours(h.outcome.pendingMinutes), type: "hours" },
        ],
      },
      {
        kind: "text",
        title: "Descrição",
        paragraphs: originalDescription
          ? [`Original (abertura): ${originalDescription}`, `Atual: ${d.description}`]
          : [d.description],
      },
      {
        kind: "text",
        title: "Resultado",
        paragraphs: closure
          ? [
              `${closure.kind === "conclusao" ? "Concluído" : "Cancelado"} por ${closure.actorName} em ${formatDate(closure.at)}.`,
              `${closure.kind === "conclusao" ? "Solução aplicada" : "Justificativa"}: ${closure.text ?? "não registrada"}`,
              ...(closure.notes ? [`Observações finais: ${closure.notes}`] : []),
            ]
          : ["PR ainda não encerrado."],
      },
      {
        kind: "table",
        title: "Linha do tempo",
        columns: [
          { key: "at", header: "Data e hora", type: "datetime" },
          { key: "actor", header: "Usuário", type: "text", width: 18 },
          { key: "kind", header: "Tipo", type: "text", width: 14 },
          { key: "action", header: "Ação", type: "text", width: 32 },
          { key: "changes", header: "Antes -> depois", type: "text", width: 34 },
          { key: "notes", header: "Motivo / texto registrado", type: "text", width: 40 },
        ],
        rows: d.timeline.map((e) => ({
          at: e.createdAt,
          actor: e.actorName,
          kind: TIMELINE_KIND_LABEL[e.kind],
          action: e.action,
          changes: e.changes.map((c) => (c.long ? `${c.label} alterada` : `${c.label}: ${c.from} -> ${c.to}`)).join("; ") || null,
          notes: e.notes.map((x) => `${x.label}: ${x.text}`).join("; ") || null,
        })),
      },
      {
        kind: "table",
        title: "Responsáveis",
        columns: [
          { key: "at", header: "Data e hora", type: "datetime" },
          { key: "kind", header: "Tipo", type: "text", width: 18 },
          { key: "from", header: "De", type: "text", width: 18 },
          { key: "to", header: "Para", type: "text", width: 18 },
          { key: "actor", header: "Registrado por", type: "text", width: 18 },
          { key: "reason", header: "Motivo", type: "text", width: 34 },
        ],
        rows: h.assignments.entries.map((e) => ({
          at: e.at,
          kind: ASSIGNMENT_KIND_LABEL[e.kind],
          from: e.from,
          to: e.to ?? "sem responsável",
          actor: e.actorName,
          reason: e.reason ?? "não registrado",
        })),
      },
      {
        kind: "table",
        title: "Prioridades e SLA",
        columns: [
          { key: "at", header: "Data e hora", type: "datetime" },
          { key: "from", header: "De", type: "text", width: 10 },
          { key: "to", header: "Para", type: "text", width: 10 },
          { key: "actor", header: "Por", type: "text", width: 16 },
          { key: "fromDue", header: "Prazo anterior", type: "datetime" },
          { key: "toDue", header: "Novo prazo", type: "datetime" },
          { key: "reason", header: "Motivo", type: "text", width: 30 },
        ],
        rows: h.priorities.changes.map((c) => ({
          at: c.at,
          from: c.from.name,
          to: c.to.name,
          actor: c.actorName,
          fromDue: c.fromDueAt,
          toDue: c.toDueAt,
          reason: c.reason ?? "não registrado",
        })),
      },
      {
        kind: "table",
        title: "Comentários",
        columns: [
          { key: "at", header: "Data e hora", type: "datetime" },
          { key: "author", header: "Autor", type: "text", width: 18 },
          { key: "profile", header: "Perfil", type: "text", width: 16 },
          { key: "visibility", header: "Visibilidade", type: "text", width: 10 },
          { key: "body", header: "Comentário", type: "text", width: 50 },
        ],
        rows: d.comments.map((c) => ({
          at: c.createdAt,
          author: c.author.name,
          profile: c.byRequester ? "Solicitante" : `Equipe de TI (${ROLE_LABEL[c.author.role]})`,
          visibility: c.visibility === "INTERNO" ? "Interno" : "Público",
          body: c.body,
        })),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Soluções aplicadas
// ---------------------------------------------------------------------------

export async function buildSolutionsReport(db: Db, filters: SolutionFilters, viewer: Viewer, now: Date): Promise<Report> {
  const [result, n] = await Promise.all([searchSolutions(db, { ...filters, page: 1 }, { pageSize: EXPORT_MAX_ROWS }), names(db)]);
  return {
    title: "Soluções aplicadas",
    fileName: "solucoes-aplicadas",
    generatedAt: now,
    generatedBy: viewer.name,
    period: range(filters.closedFrom, filters.closedTo) ? `Conclusões de ${range(filters.closedFrom, filters.closedTo)}` : undefined,
    filters: compact([
      ["Pesquisa", filters.q && `"${filters.q}"`],
      ["Categoria", n.category(filters.categoryId)],
      ["Conclusão", range(filters.closedFrom, filters.closedTo)],
    ]),
    sections: [
      {
        kind: "text",
        title: "Observação",
        paragraphs: ["As soluções são referências de atendimentos anteriores. Avalie cada caso antes de aplicar."],
      },
      {
        kind: "table",
        title: "Soluções",
        note: limitNote(result.items.length, result.total),
        columns: [
          { key: "number", header: "Número", type: "text", width: 14 },
          { key: "title", header: "Título", type: "text", width: 28 },
          { key: "category", header: "Categoria", type: "text", width: 14 },
          { key: "sector", header: "Setor", type: "text", width: 14 },
          { key: "concludedAt", header: "Concluído em", type: "datetime" },
          { key: "actor", header: "Concluído por", type: "text", width: 16 },
          { key: "resolution", header: "Resolução (h)", type: "hours", width: 10 },
          { key: "solution", header: "Solução aplicada", type: "text", width: 44 },
          { key: "notes", header: "Observações", type: "text", width: 28 },
          { key: "previous", header: "Soluções anteriores (reaberto)", type: "text", width: 32 },
        ],
        rows: result.items.map((i) => ({
          number: i.number,
          title: i.title,
          category: i.categoryName,
          sector: i.sectorName,
          concludedAt: i.final.at,
          actor: i.final.actorName,
          resolution: toHours(i.resolutionMinutes),
          solution: i.final.solution,
          notes: i.final.notes,
          previous: i.previous.map((p) => p.solution).join("; ") || null,
        })),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Problemas recorrentes
// ---------------------------------------------------------------------------

export async function buildRecurrenceReport(db: Db, filters: RecurrenceFilters, viewer: Viewer, now: Date): Promise<Report> {
  const [r, n] = await Promise.all([getRecurrenceReport(db, filters, now), names(db)]);
  const period = r.window.custom ? range(filters.from, filters.to)! : RECURRENCE_PERIOD_LABEL[filters.period];
  return {
    title: "Problemas recorrentes",
    fileName: "problemas-recorrentes",
    generatedAt: now,
    generatedBy: viewer.name,
    period,
    filters: compact([
      ["Categoria", n.category(filters.categoryId)],
      ["Setor", n.sector(filters.sectorId)],
      ["Mínimo de ocorrências", String(filters.min)],
    ]),
    sections: [
      {
        kind: "keyvalue",
        title: "Resumo",
        items: [
          { label: "PRs analisados", value: r.analyzed, type: "integer" },
          { label: "Problemas recorrentes", value: r.groups.length, type: "integer" },
          { label: "PRs em problemas recorrentes", value: r.recurringTickets, type: "integer" },
          { label: "Mais registrado", value: r.groups[0] ? `${r.groups[0].label} (${r.groups[0].count})` : null },
        ],
      },
      {
        kind: "text",
        title: "Critério",
        paragraphs: [
          "PRs com títulos semelhantes (60% ou mais das palavras em comum, sem acentos e palavras vazias). Mesma categoria ou setor não bastam para agrupar.",
          ...(r.limited ? ["O período tinha mais PRs que o limite da análise: foram considerados os mais recentes."] : []),
        ],
      },
      {
        kind: "table",
        title: "Problemas",
        columns: [
          { key: "label", header: "Problema", type: "text", width: 30 },
          { key: "count", header: "Ocorrências", type: "integer", width: 10 },
          { key: "first", header: "Primeira", type: "date" },
          { key: "last", header: "Última", type: "date" },
          { key: "peak", header: "Pico", type: "text", width: 12 },
          { key: "categories", header: "Categorias", type: "text", width: 22 },
          { key: "sectors", header: "Setores", type: "text", width: 34 },
        ],
        rows: r.groups.map((g) => ({
          label: g.label,
          count: g.count,
          first: g.firstAt,
          last: g.lastAt,
          peak: `${formatMonth(g.peak.month)} (${g.peak.count})`,
          categories: g.categories.map((c) => `${c.name} (${c.count})`).join(", "),
          sectors: g.sectors.map((s) => `${s.name} (${s.count})`).join(", "),
        })),
      },
      {
        kind: "table",
        title: "PRs dos problemas",
        columns: [
          { key: "group", header: "Problema", type: "text", width: 28 },
          { key: "number", header: "Número", type: "text", width: 14 },
          { key: "title", header: "Título", type: "text", width: 30 },
          { key: "openedAt", header: "Abertura", type: "datetime" },
          { key: "sector", header: "Setor", type: "text", width: 16 },
          { key: "category", header: "Categoria", type: "text", width: 16 },
        ],
        rows: r.groups.flatMap((g) =>
          g.tickets.map((t) => ({ group: g.label, number: t.number, title: t.title, openedAt: t.openedAt, sector: t.sectorName, category: t.categoryName })),
        ),
      },
      shareTable("Por categoria", "Categoria", r.byCategory),
      shareTable("Por setor", "Setor", r.bySector),
      {
        kind: "table",
        title: "Por mês",
        columns: [
          { key: "month", header: "Mês", type: "text", width: 12 },
          { key: "total", header: "PRs", type: "integer" },
          { key: "recurring", header: "Recorrentes", type: "integer" },
        ],
        rows: r.monthly.map((m) => ({ month: formatMonth(m.month), total: m.total, recurring: m.recurring })),
      },
    ],
  };
}

function shareTable(title: string, header: string, rows: { name: string; total: number; recurring: number }[]) {
  return {
    kind: "table" as const,
    title,
    columns: [
      { key: "name", header, type: "text" as const, width: 22 },
      { key: "total", header: "PRs", type: "integer" as const },
      { key: "recurring", header: "Recorrentes", type: "integer" as const },
    ],
    rows: rows.map((r) => ({ name: r.name, total: r.total, recurring: r.recurring })),
  };
}

// ---------------------------------------------------------------------------
// Indicadores e estatísticas por período (com a comparação)
// ---------------------------------------------------------------------------

export async function buildStatsReport(db: Db, filters: StatsFilters, viewer: Viewer, now: Date): Promise<Report> {
  const period = resolveStatsPeriod(filters, now);
  const cmp = resolveComparison(filters, now);
  const [s, current, previous] = await Promise.all([
    getHistoryStats(db, period.window),
    getHistoryStats(db, cmp.current),
    getHistoryStats(db, cmp.previous),
  ]);
  const c = comparePeriods(current, previous);
  const pct = (v: number | null) => (v === null ? null : v);
  return {
    title: "Indicadores históricos",
    fileName: "indicadores-historicos",
    generatedAt: now,
    generatedBy: viewer.name,
    period: period.window.label,
    filters: compact([["Comparação", `${COMPARISON_LABEL[filters.compare]}: ${cmp.current.label} x ${cmp.previous.label}`]]),
    sections: [
      {
        kind: "keyvalue",
        title: "Indicadores do período",
        items: [
          { label: "PRs registrados", value: s.registered, type: "integer" },
          { label: "PRs concluídos", value: s.concluded, type: "integer" },
          { label: "PRs cancelados", value: s.cancelled, type: "integer" },
          { label: "PRs reabertos", value: s.reopened, type: "integer" },
          { label: "Tempo médio de resolução (h)", value: toHours(s.avgResolutionMinutes), type: "hours" },
          { label: "Dentro do SLA", value: pct(s.onTimePercent), type: "percent" },
          { label: "Trocas de responsável por PR", value: s.avgAssigneeChanges, type: "decimal" },
          { label: "Problema mais recorrente", value: s.topRecurring[0] ? `${s.topRecurring[0].label} (${s.topRecurring[0].count})` : null },
        ],
      },
      {
        kind: "table",
        title: "Por mês",
        columns: [
          { key: "month", header: "Mês", type: "text", width: 12 },
          { key: "registered", header: "Registrados", type: "integer" },
          { key: "concluded", header: "Concluídos", type: "integer" },
          { key: "cancelled", header: "Cancelados", type: "integer" },
          { key: "reopened", header: "Reaberturas", type: "integer" },
          { key: "sla", header: "No prazo", type: "percent" },
        ],
        rows: s.monthly.map((m) => ({ month: formatMonth(m.month), registered: m.registered, concluded: m.concluded, cancelled: m.cancelled, reopened: m.reopened, sla: m.onTimePercent })),
      },
      {
        kind: "table",
        title: "Por categoria",
        columns: [
          { key: "name", header: "Categoria", type: "text", width: 20 },
          { key: "registered", header: "Registrados", type: "integer" },
          { key: "concluded", header: "Concluídos", type: "integer" },
          { key: "avg", header: "Tempo médio (h)", type: "hours" },
          { key: "sla", header: "No prazo", type: "percent" },
        ],
        rows: s.byCategory.map((x) => ({ name: x.name, registered: x.registered, concluded: x.concluded, avg: toHours(x.avgResolutionMinutes), sla: x.onTimePercent })),
      },
      {
        kind: "table",
        title: "Por setor e prioridade",
        columns: [
          { key: "group", header: "Agrupamento", type: "text", width: 14 },
          { key: "name", header: "Nome", type: "text", width: 20 },
          { key: "registered", header: "Registrados", type: "integer" },
        ],
        rows: [
          ...s.bySector.map((x) => ({ group: "Setor", name: x.name, registered: x.registered })),
          ...s.byPriority.map((x) => ({ group: "Prioridade", name: x.name, registered: x.registered })),
        ],
      },
      {
        kind: "table",
        title: "Técnicos",
        columns: [
          { key: "name", header: "Técnico", type: "text", width: 20 },
          { key: "concluded", header: "Concluídos", type: "integer" },
          { key: "avg", header: "Tempo médio (h)", type: "hours" },
          { key: "sla", header: "No prazo", type: "percent" },
        ],
        rows: s.topTechnicians.map((t) => ({ name: t.name, concluded: t.concluded, avg: toHours(t.avgResolutionMinutes), sla: t.onTimePercent })),
      },
      {
        kind: "table",
        title: "Comparação de períodos",
        note: c.sufficient ? undefined : "Sem dados suficientes no período de comparação: as variações não são calculadas.",
        columns: [
          { key: "metric", header: "Indicador", type: "text", width: 26 },
          { key: "current", header: cmp.current.label, type: "decimal", width: 16 },
          { key: "previous", header: cmp.previous.label, type: "decimal", width: 16 },
          { key: "change", header: "Variação", type: "text", width: 14 },
        ],
        rows: comparisonRows(c, current, previous),
      },
      {
        kind: "table",
        title: "Comparação por categoria",
        columns: [
          { key: "name", header: "Categoria", type: "text", width: 20 },
          { key: "current", header: cmp.current.label, type: "integer", width: 16 },
          { key: "previous", header: cmp.previous.label, type: "integer", width: 16 },
          { key: "delta", header: "Diferença", type: "integer" },
        ],
        rows: c.categories.map((x) => ({ name: x.name, current: x.current, previous: x.previous, delta: x.delta })),
      },
    ],
  };
}

/** Linhas da tabela de comparação (contagens, tempo médio e SLA). */
function comparisonRows(
  c: ReturnType<typeof comparePeriods>,
  current: { avgResolutionMinutes: number | null; onTimePercent: number | null },
  previous: { avgResolutionMinutes: number | null; onTimePercent: number | null },
): Record<string, CellValue>[] {
  const counts: [string, Comparison][] = [
    ["PRs registrados", c.registered],
    ["PRs concluídos", c.concluded],
    ["PRs cancelados", c.cancelled],
    ["PRs reabertos", c.reopened],
  ];
  const oneDecimal = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
  return [
    ...counts.map(([metric, x]) => ({ metric, current: x.current, previous: x.previous, change: changeText(x.deltaPercent, x.delta) })),
    {
      metric: "Tempo médio de resolução (h)",
      current: toHours(current.avgResolutionMinutes),
      previous: toHours(previous.avgResolutionMinutes),
      change: c.avgResolution ? changeText(c.avgResolution.deltaPercent, c.avgResolution.delta) : "-",
    },
    {
      metric: "Dentro do SLA (%)",
      current: oneDecimal(current.onTimePercent),
      previous: oneDecimal(previous.onTimePercent),
      change: c.onTimePoints
        ? `${c.onTimePoints.delta >= 0 ? "+" : "-"}${Math.abs(c.onTimePoints.delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`
        : "-",
    },
  ];
}

function changeText(deltaPercent: number | null, delta: number | null): string {
  if (delta === null) return "-";
  if (deltaPercent === null) return `${delta >= 0 ? "+" : "-"}${Math.abs(delta).toLocaleString("pt-BR")}`;
  return `${deltaPercent >= 0 ? "+" : "-"}${formatPercent(Math.abs(deltaPercent))}`;
}
