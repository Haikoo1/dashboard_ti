// Filtros da página de estoque, lidos do endereço. Valor inválido é ignorado.
import { parseSupplyFilters, supplyFiltersToQuery, type SupplyListFilters } from "./list-filters";

export const STOCK_SITUATION_FILTERS = ["disponivel", "baixo", "sem", "inativo"] as const;

export type StockListFilters = Omit<SupplyListFilters, "status"> & {
  /** Nulo: todos os ativos. */
  situation: (typeof STOCK_SITUATION_FILTERS)[number] | null;
};

export function parseStockFilters(params: Record<string, string | string[] | undefined>): StockListFilters {
  const { q, type, manufacturerId, page } = parseSupplyFilters(params);
  return { q, type, manufacturerId, page, situation: STOCK_SITUATION_FILTERS.find((s) => s === params.situacao) ?? null };
}

export function stockFiltersToQuery({ situation, page, ...filters }: StockListFilters): string {
  const query = new URLSearchParams(supplyFiltersToQuery({ ...filters, status: "ativos", page: 1 }));
  if (situation) query.set("situacao", situation);
  if (page > 1) query.set("pagina", String(page));
  const text = query.toString();
  return text ? `?${text}` : "";
}
