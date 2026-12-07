import { describe, expect, it } from "vitest";
import { articleFiltersToQuery, effectiveSort, parseArticleFilters } from "./search";

describe("filtros do endereço", () => {
  it("lê o que é válido e informa o que ignorou", () => {
    const { filters, ignored } = parseArticleFilters({
      busca: "  trocar toner ",
      categoria: "3",
      tipo: "x",
      tag: "Wi Fi",
      autor: "2",
      status: "PUBLICADO",
      atualizado_de: "2026-12-01",
      atualizado_ate: "2026-13-45",
      ordem: "consultas",
      pagina: "0",
    });
    expect(filters).toEqual({ q: "trocar toner", categoryId: 3, tag: "wi-fi", authorId: 2, status: "PUBLICADO", updatedFrom: "2026-12-01", sort: "consultas", page: 1 });
    expect(ignored.sort()).toEqual(["atualizado_ate", "pagina", "tipo"]);
  });

  it("status e ordem desconhecidos são ignorados", () => {
    const { filters, ignored } = parseArticleFilters({ status: "APAGADO", ordem: "aleatorio" });
    expect(filters).toEqual({ page: 1 });
    expect(ignored).toEqual(["status", "ordem"]);
  });

  it("monta o endereço sem a página 1 e sem campos vazios", () => {
    expect(articleFiltersToQuery({ q: "wi-fi", categoryId: 2, page: 1 })).toBe("?busca=wi-fi&categoria=2");
    expect(articleFiltersToQuery({ page: 3 })).toBe("?pagina=3");
    expect(articleFiltersToQuery({ page: 1 })).toBe("");
  });

  it("relevância só vale com pesquisa", () => {
    expect(effectiveSort({ q: "a" })).toBe("relevancia");
    expect(effectiveSort({})).toBe("recentes");
    expect(effectiveSort({ sort: "relevancia" })).toBe("recentes");
    expect(effectiveSort({ q: "a", sort: "titulo" })).toBe("titulo");
  });
});
