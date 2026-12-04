// Pesquisa e filtros da lista de suprimentos, lidos do endereço. Valor inválido é ignorado.
import type { SupplyType } from "@/generated/prisma/enums";
import { SUPPLY_TYPES } from "./schemas";

export const SUPPLY_PAGE_SIZE = 20;
export const SUPPLY_STATUS_FILTERS = ["ativos", "inativos", "todos"] as const;

export type SupplyListFilters = {
  q: string;
  type: SupplyType | null;
  manufacturerId: number | null;
  status: (typeof SUPPLY_STATUS_FILTERS)[number];
  page: number;
};

type Params = Record<string, string | string[] | undefined>;

export function parseSupplyFilters(params: Params): SupplyListFilters {
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const id = (key: string) => (/^[1-9]\d{0,8}$/.test(one(key)) ? Number(one(key)) : null);
  return {
    q: one("q").slice(0, 100),
    type: SUPPLY_TYPES.find((t) => t === one("tipo")) ?? null,
    manufacturerId: id("fabricante"),
    status: SUPPLY_STATUS_FILTERS.find((s) => s === one("situacao")) ?? "ativos",
    page: id("pagina") ?? 1,
  };
}

export function supplyFiltersToQuery(f: SupplyListFilters): string {
  const query = new URLSearchParams();
  if (f.q) query.set("q", f.q);
  if (f.type) query.set("tipo", f.type);
  if (f.manufacturerId) query.set("fabricante", String(f.manufacturerId));
  if (f.status !== "ativos") query.set("situacao", f.status);
  if (f.page > 1) query.set("pagina", String(f.page));
  const text = query.toString();
  return text ? `?${text}` : "";
}
