// Filtros da consulta histórica de PRs, lidos do endereço da página.
// Ex.: /historico?busca=impressora&campo=titulo&status=encerrados&reabertos=1&ordem=resolucao
//
// Mesmo padrão da listagem de PRs: valores inválidos são ignorados e informados
// à tela, para que um link antigo ou digitado errado nunca quebre a página.
import { z } from "zod";
import { TicketStatus } from "@/generated/prisma/enums";
import { parseIsoDate } from "@/lib/time-zone";

/** Onde procurar o texto da pesquisa. */
export const SEARCH_FIELDS = ["tudo", "numero", "titulo", "solicitante"] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];
export const SEARCH_FIELD_LABEL: Record<SearchField, string> = {
  tudo: "Número, título ou solicitante",
  numero: "Número",
  titulo: "Título",
  solicitante: "Solicitante",
};

/** Status atual, ou o grupo "encerrados" (concluídos e cancelados). */
export const CLOSED_GROUP = "encerrados";
export type HistoryStatus = TicketStatus | typeof CLOSED_GROUP;

export const HISTORY_SORTS = ["abertura", "encerramento", "numero", "prioridade", "resolucao"] as const;
export type HistorySort = (typeof HISTORY_SORTS)[number];
export const HISTORY_SORT_LABEL: Record<HistorySort, string> = {
  abertura: "Data de abertura",
  encerramento: "Data de encerramento",
  numero: "Número",
  prioridade: "Prioridade",
  resolucao: "Tempo de resolução",
};
/** Direção padrão: mais recentes, maiores números, mais urgentes, resoluções mais longas. */
export const HISTORY_DEFAULT_DIRECTION: Record<HistorySort, "asc" | "desc"> = {
  abertura: "desc",
  encerramento: "desc",
  numero: "desc",
  prioridade: "asc",
  resolucao: "desc",
};

export const HISTORY_PAGE_SIZE = 20;

export type HistoryFilters = {
  q?: string;
  field: SearchField;
  status?: HistoryStatus;
  priorityId?: number;
  categoryId?: number;
  sectorId?: number;
  /** Responsável atual ou, se não houver, o último que o histórico registra. */
  assigneeId?: number;
  /** PRs reabertos ao menos uma vez. */
  reopened?: true;
  /** PRs que tiveram mais de um responsável atribuído. */
  multipleAssignees?: true;
  /** Período de abertura (dias inteiros, horário de Brasília). */
  openedFrom?: string;
  openedTo?: string;
  /** Período de encerramento: data em que o PR foi concluído ou cancelado. */
  closedFrom?: string;
  closedTo?: string;
  sort: HistorySort;
  direction: "asc" | "desc";
  page: number;
};

export const HISTORY_PARAM = {
  q: "busca",
  field: "campo",
  status: "status",
  priorityId: "prioridade",
  categoryId: "categoria",
  sectorId: "setor",
  assigneeId: "responsavel",
  reopened: "reabertos",
  multipleAssignees: "transferidos",
  openedFrom: "aberto_de",
  openedTo: "aberto_ate",
  closedFrom: "encerrado_de",
  closedTo: "encerrado_ate",
  sort: "ordem",
  direction: "direcao",
  page: "pagina",
} as const satisfies Record<keyof HistoryFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;

const id = z.coerce.number().int().positive();
const isoDate = z.string().refine((v) => parseIsoDate(v) !== null);
const flag = z.literal("1").transform(() => true as const);

const FIELDS = {
  q: z.string().trim().min(1).max(100),
  field: z.enum(SEARCH_FIELDS),
  status: z.union([z.literal(CLOSED_GROUP), z.enum(TicketStatus)]),
  priorityId: id,
  categoryId: id,
  sectorId: id,
  assigneeId: id,
  reopened: flag,
  multipleAssignees: flag,
  openedFrom: isoDate,
  openedTo: isoDate,
  closedFrom: isoDate,
  closedTo: isoDate,
  sort: z.enum(HISTORY_SORTS),
  direction: z.enum(["asc", "desc"]),
  page: id,
} as const;

export function parseHistoryFilters(params: SearchParams): { filters: HistoryFilters; ignored: string[] } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];

  for (const [key, schema] of Object.entries(FIELDS)) {
    const name = HISTORY_PARAM[key as keyof typeof HISTORY_PARAM];
    const raw = first(params[name]);
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(name);
  }

  const sort = (result.sort as HistorySort | undefined) ?? "abertura";
  return {
    filters: {
      ...(result as Partial<HistoryFilters>),
      field: (result.field as SearchField | undefined) ?? "tudo",
      sort,
      direction: (result.direction as "asc" | "desc" | undefined) ?? HISTORY_DEFAULT_DIRECTION[sort],
      page: (result.page as number | undefined) ?? 1,
    },
    ignored,
  };
}

/** Endereço da consulta histórica a partir dos filtros (omitindo os valores padrão). */
export function historyFiltersToQuery(filters: Partial<HistoryFilters>): string {
  const params = new URLSearchParams();
  const sort = filters.sort ?? "abertura";
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "page" && value === 1) continue;
    if (key === "field" && (value === "tudo" || !filters.q)) continue;
    if (key === "sort" && value === "abertura") continue;
    if (key === "direction" && value === HISTORY_DEFAULT_DIRECTION[sort]) continue;
    params.set(HISTORY_PARAM[key as keyof typeof HISTORY_PARAM], value === true ? "1" : String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** Há algum filtro aplicado (além de campo de pesquisa, ordenação e página)? */
export function hasHistoryFilters(filters: HistoryFilters): boolean {
  return Object.entries(filters).some(([key, value]) => !["field", "sort", "direction", "page"].includes(key) && value !== undefined);
}

/** Filtros rápidos exibidos como botões no topo da consulta. */
export const QUICK_FILTERS = [
  { key: "encerrados", label: "Encerrados", apply: { status: CLOSED_GROUP } },
  { key: "concluidos", label: "Concluídos", apply: { status: "CONCLUIDO" } },
  { key: "cancelados", label: "Cancelados", apply: { status: "CANCELADO" } },
  { key: "reabertos", label: "Reabertos", apply: { reopened: true } },
  { key: "transferidos", label: "Várias atribuições", apply: { multipleAssignees: true } },
] as const satisfies readonly { key: string; label: string; apply: Partial<HistoryFilters> }[];

/** O filtro rápido está ligado com os filtros atuais? */
export function isQuickFilterActive(filters: HistoryFilters, apply: Partial<HistoryFilters>): boolean {
  return Object.entries(apply).every(([k, v]) => filters[k as keyof HistoryFilters] === v);
}
