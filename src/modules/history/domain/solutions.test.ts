import { describe, expect, it } from "vitest";
import { highlightParts, parseSolutionFilters, solutionFiltersToQuery } from "./solutions";
import { searchTerms } from "./text";

describe("filtros da pesquisa de soluções", () => {
  it("lê, valida e monta o endereço", () => {
    const { filters, ignored } = parseSolutionFilters({ busca: " vpn ", categoria: "2", concluido_de: "2026-01-01", pagina: "x" });
    expect(filters).toEqual({ q: "vpn", categoryId: 2, closedFrom: "2026-01-01", page: 1 });
    expect(ignored).toEqual(["pagina"]);
    expect(solutionFiltersToQuery({ ...filters, page: 3 })).toBe("?busca=vpn&categoria=2&concluido_de=2026-01-01&pagina=3");
    expect(solutionFiltersToQuery({ page: 1 })).toBe("");
  });
});

describe("destaque dos termos", () => {
  const text = (parts: ReturnType<typeof highlightParts>) => parts.map((p) => (p.match ? `[${p.text}]` : p.text)).join("");

  it("destaca sem diferença de acentos e maiúsculas, mantendo o texto original", () => {
    expect(text(highlightParts("Impressão NÃO sai; impressora reiniciada.", searchTerms("impressao nao")))).toBe(
      "[Impressão] [NÃO] sai; impressora reiniciada.",
    );
    expect(text(highlightParts("Fila de impressão limpa e spooler reiniciado", searchTerms("SPOOLER impress")))).toBe(
      "Fila de [impress]ão limpa e [spooler] reiniciado",
    );
  });

  it("sem termos, o texto fica inteiro", () => {
    expect(highlightParts("Texto qualquer", [])).toEqual([{ text: "Texto qualquer", match: false }]);
  });
});
