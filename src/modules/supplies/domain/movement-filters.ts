// Pesquisa, filtros e ordem do histórico de movimentações, lidos do endereço. Valor inválido é ignorado.
import type { StockMovementType } from "@/generated/prisma/enums";
import { parseIsoDate } from "@/lib/time-zone";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import { MOVEMENT_TYPES } from "./movements";

export const MOVEMENT_PAGE_SIZE = 25;
export const MOVEMENT_ORDERS = ["recentes", "antigas", "quantidade"] as const;

export type MovementFilters = {
  q: string;
  supplyId: number | null;
  type: StockMovementType | null;
  actorId: number | null;
  printerId: number | null;
  sectorId: number | null;
  ticket: string | null;
  from: string | null;
  to: string | null;
  order: (typeof MOVEMENT_ORDERS)[number];
  page: number;
};

export function parseMovementFilters(params: Record<string, string | string[] | undefined>): MovementFilters {
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const id = (key: string) => (/^[1-9]\d{0,8}$/.test(one(key)) ? Number(one(key)) : null);
  const date = (key: string) => (parseIsoDate(one(key)) ? one(key) : null);
  return {
    q: one("q").slice(0, 100),
    supplyId: id("suprimento"),
    type: MOVEMENT_TYPES.find((t) => t === one("tipo")) ?? null,
    actorId: id("responsavel"),
    printerId: id("impressora"),
    sectorId: id("setor"),
    ticket: parseTicketNumber(one("pr")),
    from: date("de"),
    to: date("ate"),
    order: MOVEMENT_ORDERS.find((o) => o === one("ordem")) ?? "recentes",
    page: id("pagina") ?? 1,
  };
}

export function movementFiltersToQuery(f: MovementFilters): string {
  const entries: [string, string | number | null][] = [
    ["q", f.q],
    ["suprimento", f.supplyId],
    ["tipo", f.type],
    ["responsavel", f.actorId],
    ["impressora", f.printerId],
    ["setor", f.sectorId],
    ["pr", f.ticket],
    ["de", f.from],
    ["ate", f.to],
    ["ordem", f.order === "recentes" ? null : f.order],
    ["pagina", f.page > 1 ? f.page : null],
  ];
  const query = new URLSearchParams(entries.flatMap(([key, value]) => (value ? [[key, String(value)]] : [])));
  const text = query.toString();
  return text ? `?${text}` : "";
}
