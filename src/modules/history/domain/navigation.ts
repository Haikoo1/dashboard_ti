// Parâmetros de navegação do detalhe histórico: aba (?aba=) e página de origem (?origem=).

export const HISTORY_TAB_KEYS = ["resumo", "linha-do-tempo", "responsaveis", "prioridades", "comentarios"] as const;
export type HistoryTabKey = (typeof HISTORY_TAB_KEYS)[number];

export function parseHistoryTab(value: string | undefined): HistoryTabKey {
  return (HISTORY_TAB_KEYS as readonly string[]).includes(value ?? "") ? (value as HistoryTabKey) : "resumo";
}

/** Áreas do Histórico de onde se pode abrir o detalhe de um PR. */
const ORIGIN_PATTERN = /^\/historico(\/(solucoes|recorrentes|estatisticas))?(\?[^#\\]*)?$/;

/**
 * Página de origem (com os filtros) para o "Voltar". Só aceita endereços das
 * áreas do Histórico, nunca outro site ou outra parte do sistema.
 */
export function parseOrigin(value: string | undefined): string {
  return value && value.length <= 600 && ORIGIN_PATTERN.test(value) && !value.includes("//") ? value : "";
}

/** Endereço do histórico de um PR, levando a página de origem para o "Voltar". */
export function historyTicketHref(number: string, origin = ""): string {
  return `/historico/${number}${origin ? `?origem=${encodeURIComponent(origin)}` : ""}`;
}
