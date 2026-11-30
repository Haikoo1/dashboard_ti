// Parâmetros de navegação do detalhe histórico: aba (?aba=) e consulta de origem (?origem=).

export const HISTORY_TAB_KEYS = ["resumo", "linha-do-tempo", "responsaveis", "prioridades", "comentarios"] as const;
export type HistoryTabKey = (typeof HISTORY_TAB_KEYS)[number];

export function parseHistoryTab(value: string | undefined): HistoryTabKey {
  return (HISTORY_TAB_KEYS as readonly string[]).includes(value ?? "") ? (value as HistoryTabKey) : "resumo";
}

/**
 * Consulta de origem (filtros da listagem) para o "Voltar". Só aceita uma query
 * string simples ("?..."), nunca um endereço: evita levar o usuário para fora.
 */
export function parseOrigin(value: string | undefined): string {
  return value && value.startsWith("?") && value.length <= 600 && !/[#\\]|\/\//.test(value) ? value : "";
}
