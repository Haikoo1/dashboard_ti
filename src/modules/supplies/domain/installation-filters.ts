// Pesquisa e filtros da lista de instalações, lidos do endereço. Valor inválido é ignorado.
export const INSTALLATION_PAGE_SIZE = 25;
export const INSTALLATION_STATUS_FILTERS = ["instaladas", "retiradas", "anuladas"] as const;

export type InstallationFilters = {
  q: string;
  printerId: number | null;
  status: (typeof INSTALLATION_STATUS_FILTERS)[number] | null;
  page: number;
};

export function parseInstallationFilters(params: Record<string, string | string[] | undefined>): InstallationFilters {
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const id = (key: string) => (/^[1-9]\d{0,8}$/.test(one(key)) ? Number(one(key)) : null);
  return { q: one("q").slice(0, 100), printerId: id("impressora"), status: INSTALLATION_STATUS_FILTERS.find((s) => s === one("situacao")) ?? null, page: id("pagina") ?? 1 };
}

export function installationFiltersToQuery(f: InstallationFilters): string {
  const query = new URLSearchParams();
  if (f.q) query.set("q", f.q);
  if (f.printerId) query.set("impressora", String(f.printerId));
  if (f.status) query.set("situacao", f.status);
  if (f.page > 1) query.set("pagina", String(f.page));
  const text = query.toString();
  return text ? `?${text}` : "";
}
