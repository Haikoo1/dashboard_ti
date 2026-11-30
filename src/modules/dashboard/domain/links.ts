// Links do Dashboard para a listagem de PRs, com os filtros equivalentes a
// cada número. A listagem só mostra a situação ATUAL dos PRs; por isso os cards
// de "situação" só viram link quando o período termina agora.
import { listFiltersToQuery, type TicketListFilters } from "@/modules/tickets/domain/list-filters";
import { toIsoDate, windowDays } from "./format";
import type { DashboardRange } from "./period";

export type IndicatorLinks = {
  /** PRs abertos no período. */
  registered: string;
  /** PRs concluídos no período. */
  concluded: string;
  /** Situação atual: null quando o período termina no passado. */
  open: string | null;
  inProgress: string | null;
  pending: string | null;
  overdue: string | null;
};

export function ticketsHref(filters: Partial<TicketListFilters>): string {
  return `/prs${listFiltersToQuery(filters)}`;
}

/** O período termina agora? (cards de situação mostram a situação atual) */
export function rangeEndsNow(range: DashboardRange): boolean {
  return range.current.end.getTime() >= range.now.getTime();
}

export function indicatorLinks(range: DashboardRange): IndicatorLinks {
  const { first, last } = windowDays(range.current);
  const from = toIsoDate(first);
  const to = toIsoDate(last);
  const now = rangeEndsNow(range);
  return {
    registered: ticketsHref({ openedFrom: from, openedTo: to }),
    concluded: ticketsHref({ closedFrom: from, closedTo: to }),
    open: now ? ticketsHref({ status: "ABERTO" }) : null,
    inProgress: now ? ticketsHref({ status: "EM_ANDAMENTO" }) : null,
    pending: now ? ticketsHref({ status: "PENDENTE" }) : null,
    overdue: now ? ticketsHref({ situation: "atrasado" }) : null,
  };
}
