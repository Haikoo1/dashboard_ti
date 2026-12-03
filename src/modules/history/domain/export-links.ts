// Endereços de exportação do Histórico (sem dependências pesadas: usado pelas telas).

export const EXPORT_KINDS = ["listagem", "pr", "solucoes", "recorrentes", "estatisticas"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];
export const EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** Endereço de exportação com os mesmos filtros da página (sem a paginação). */
export function exportHref(kind: ExportKind, format: ExportFormat, query: string): string {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  params.delete("pagina");
  params.set("formato", format);
  return `/historico/exportar/${kind}?${params.toString()}`;
}
