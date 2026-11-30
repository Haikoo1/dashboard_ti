import { describe, expect, it } from "vitest";
import { canAccessHistory } from "./access";
import { hasHistoryFilters, historyFiltersToQuery, isQuickFilterActive, parseHistoryFilters, QUICK_FILTERS } from "./filters";
import { escapeLike, normalizeText, searchTerms } from "./text";

describe("texto da pesquisa", () => {
  it("normaliza maiúsculas, acentos e espaços", () => {
    expect(normalizeText("  Impressora   NÃO imprime  ")).toBe("impressora nao imprime");
    expect(normalizeText("Ação, Conexão, Licença")).toBe("acao, conexao, licenca");
  });
  it("termos sem repetição, no máximo 8", () => {
    expect(searchTerms("VPN vpn conexão")).toEqual(["vpn", "conexao"]);
    expect(searchTerms("a b c d e f g h i j")).toHaveLength(8);
    expect(searchTerms("   ")).toEqual([]);
  });
  it("escapa curingas do LIKE", () => {
    expect(escapeLike("100%_ok\\")).toBe("100\\%\\_ok\\\\");
  });
});

describe("filtros do histórico", () => {
  it("lê os parâmetros e aplica os padrões", () => {
    const { filters, ignored } = parseHistoryFilters({
      busca: "impressora",
      campo: "titulo",
      status: "encerrados",
      reabertos: "1",
      transferidos: "1",
      responsavel: "3",
      encerrado_de: "2026-01-01",
      ordem: "resolucao",
    });
    expect(ignored).toEqual([]);
    expect(filters).toEqual({
      q: "impressora",
      field: "titulo",
      status: "encerrados",
      reopened: true,
      multipleAssignees: true,
      assigneeId: 3,
      closedFrom: "2026-01-01",
      sort: "resolucao",
      direction: "desc",
      page: 1,
    });
  });

  it("valores inválidos são ignorados e informados", () => {
    const { filters, ignored } = parseHistoryFilters({ status: "XYZ", reabertos: "sim", aberto_de: "2026-13-40", pagina: "0", campo: "email" });
    expect(ignored.sort()).toEqual(["aberto_de", "campo", "pagina", "reabertos", "status"]);
    expect(filters).toEqual({ field: "tudo", sort: "abertura", direction: "desc", page: 1 });
    expect(hasHistoryFilters(filters)).toBe(false);
  });

  it("monta o endereço omitindo padrões e volta igual ao ler", () => {
    const query = historyFiltersToQuery({ q: "vpn", field: "tudo", status: "CONCLUIDO", reopened: true, sort: "abertura", direction: "desc", page: 1 });
    expect(query).toBe("?busca=vpn&status=CONCLUIDO&reabertos=1");
    // Campo de pesquisa sem texto não vai para o endereço.
    expect(historyFiltersToQuery({ field: "titulo", page: 2 })).toBe("?pagina=2");
    const back = parseHistoryFilters(Object.fromEntries(new URLSearchParams("busca=vpn&campo=numero&ordem=numero&direcao=asc")));
    expect(historyFiltersToQuery(back.filters)).toBe("?busca=vpn&campo=numero&ordem=numero&direcao=asc");
  });

  it("filtros rápidos", () => {
    const { filters } = parseHistoryFilters({ status: "encerrados", transferidos: "1" });
    const active = QUICK_FILTERS.filter((q) => isQuickFilterActive(filters, q.apply)).map((q) => q.key);
    expect(active).toEqual(["encerrados", "transferidos"]);
  });
});

describe("acesso ao histórico", () => {
  it("só técnicos e administradores ativos", () => {
    expect(canAccessHistory({ role: "TECNICO", active: true })).toBe(true);
    expect(canAccessHistory({ role: "ADMIN", active: true })).toBe(true);
    expect(canAccessHistory({ role: "SOLICITANTE", active: true })).toBe(false);
    expect(canAccessHistory({ role: "TECNICO", active: false })).toBe(false);
    expect(canAccessHistory(null)).toBe(false);
  });
});
