// Filtros da listagem de impressoras, lidos do endereço da página (mesmo padrão
// da listagem de PRs). Valores inválidos são ignorados e informados à tela.
import { z } from "zod";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { PRINTER_STATUSES } from "./schemas";

export const SORTS = ["identificacao", "fabricante", "modelo", "patrimonio", "serie", "setor", "localizacao", "ip", "status", "atualizacao"] as const;
export type SortKey = (typeof SORTS)[number];
export const defaultDirection = (sort: SortKey): "asc" | "desc" => (sort === "atualizacao" ? "desc" : "asc");
export const PAGE_SIZE = 20;

export type PrinterListFilters = {
  q?: string;
  sectorId?: number;
  manufacturerId?: number;
  modelId?: number;
  status?: PrinterStatus;
  sort: SortKey;
  direction: "asc" | "desc";
  page: number;
};

export const PARAM = {
  q: "busca",
  sectorId: "setor",
  manufacturerId: "fabricante",
  modelId: "modelo",
  status: "status",
  sort: "ordem",
  direction: "direcao",
  page: "pagina",
} as const satisfies Record<keyof PrinterListFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;
const id = z.coerce.number().int().positive();
const FIELDS = {
  q: z.string().trim().min(1).max(100),
  sectorId: id,
  manufacturerId: id,
  modelId: id,
  status: z.enum(PRINTER_STATUSES),
  sort: z.enum(SORTS),
  direction: z.enum(["asc", "desc"]),
  page: id,
} as const;

export function parseListFilters(params: SearchParams): { filters: PrinterListFilters; ignored: string[] } {
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, schema] of Object.entries(FIELDS)) {
    const value = params[PARAM[key as keyof typeof PARAM]];
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(PARAM[key as keyof typeof PARAM]);
  }
  const sort = (result.sort as SortKey | undefined) ?? "identificacao";
  return {
    filters: {
      ...(result as Partial<PrinterListFilters>),
      sort,
      direction: (result.direction as "asc" | "desc" | undefined) ?? defaultDirection(sort),
      page: (result.page as number | undefined) ?? 1,
    },
    ignored,
  };
}

export function listFiltersToQuery(filters: Partial<PrinterListFilters>): string {
  const sort = filters.sort ?? "identificacao";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "page" && value === 1) continue;
    if (key === "sort" && value === "identificacao") continue;
    if (key === "direction" && value === defaultDirection(sort)) continue;
    params.set(PARAM[key as keyof typeof PARAM], String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function hasActiveFilters(filters: PrinterListFilters): boolean {
  return Object.entries(filters).some(([key, value]) => !["sort", "direction", "page"].includes(key) && value !== undefined);
}

/** Ordem numérica de endereços: como texto, "10.0.0.10" viria antes de "10.0.0.9". */
export function compareIp(a: string, b: string): number {
  const key = (ip: string) => (ip.includes(":") ? `6${ip}` : `4${ip.split(".").map((n) => n.padStart(3, "0")).join(".")}`);
  return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}
