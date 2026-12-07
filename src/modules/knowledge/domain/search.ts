// Pesquisa e listagem de artigos: filtros do endereço, ordenação e pesos da relevância.
import { z } from "zod";
import type { KbArticleStatus } from "@/generated/prisma/enums";
import { parseIsoDate } from "@/lib/time-zone";
import { STATUSES } from "./rules";
import { normalizeTagName } from "./slug";

export const ARTICLES_PAGE_SIZE = 10;

export const SORTS = ["relevancia", "recentes", "atualizados", "consultas", "titulo"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_LABEL: Record<Sort, string> = {
  relevancia: "Mais relevantes",
  recentes: "Publicados recentemente",
  atualizados: "Atualizados recentemente",
  consultas: "Mais consultados",
  titulo: "Título (A–Z)",
};

/** Peso de cada campo na relevância (por termo encontrado). */
export const ARTICLE_WEIGHTS = { title: 10, keywords: 6, tag: 6, category: 2, summary: 3, content: 1, similar: 2 } as const;

/** Sugestões exibidas antes da primeira pesquisa. */
export const ARTICLE_EXAMPLES = ["trocar toner", "impressora não imprime", "wi-fi", "senha", "backup"];

export type ArticleFilters = {
  q?: string;
  categoryId?: number;
  typeId?: number;
  /** Forma normalizada da tag (ex.: "wi-fi"). */
  tag?: string;
  authorId?: number;
  status?: KbArticleStatus;
  updatedFrom?: string;
  updatedTo?: string;
  sort?: Sort;
  page: number;
};

export const ARTICLE_PARAM = {
  q: "busca",
  categoryId: "categoria",
  typeId: "tipo",
  tag: "tag",
  authorId: "autor",
  status: "status",
  updatedFrom: "atualizado_de",
  updatedTo: "atualizado_ate",
  sort: "ordem",
  page: "pagina",
} as const satisfies Record<keyof ArticleFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;

const FIELDS = {
  q: z.string().trim().min(1).max(100),
  categoryId: z.coerce.number().int().positive(),
  typeId: z.coerce.number().int().positive(),
  tag: z.string().trim().max(40).transform(normalizeTagName).refine((v) => v.length > 0),
  authorId: z.coerce.number().int().positive(),
  status: z.enum(STATUSES),
  updatedFrom: z.string().refine((v) => parseIsoDate(v) !== null),
  updatedTo: z.string().refine((v) => parseIsoDate(v) !== null),
  sort: z.enum(SORTS),
  page: z.coerce.number().int().positive(),
} as const;

export function parseArticleFilters(params: SearchParams): { filters: ArticleFilters; ignored: string[] } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, schema] of Object.entries(FIELDS)) {
    const name = ARTICLE_PARAM[key as keyof typeof ARTICLE_PARAM];
    const raw = first(params[name]);
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(name);
  }
  return { filters: { ...(result as Partial<ArticleFilters>), page: (result.page as number | undefined) ?? 1 }, ignored };
}

export function articleFiltersToQuery(filters: Partial<ArticleFilters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "page" && value === 1) continue;
    params.set(ARTICLE_PARAM[key as keyof typeof ARTICLE_PARAM], String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** Ordenação efetiva: relevância só existe com pesquisa; sem ela, os mais recentes primeiro. */
export function effectiveSort(filters: Pick<ArticleFilters, "q" | "sort">): Sort {
  if (filters.sort === "relevancia" && !filters.q) return "recentes";
  return filters.sort ?? (filters.q ? "relevancia" : "recentes");
}
