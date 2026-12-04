import { describe, expect, it } from "vitest";
import { compareIp, hasActiveFilters, listFiltersToQuery, parseListFilters } from "./list-filters";

describe("filtros da listagem de impressoras", () => {
  it("lê o endereço; padrão: ordem por identificação, página 1", () => {
    expect(parseListFilters({})).toEqual({ filters: { sort: "identificacao", direction: "asc", page: 1 }, ignored: [] });
    expect(parseListFilters({ busca: " hp ", setor: "2", fabricante: "3", modelo: "4", status: "MANUTENCAO", ordem: "atualizacao", pagina: "2" }).filters).toEqual({
      q: "hp",
      sectorId: 2,
      manufacturerId: 3,
      modelId: 4,
      status: "MANUTENCAO",
      sort: "atualizacao",
      direction: "desc",
      page: 2,
    });
  });

  it("valores inválidos são ignorados e informados", () => {
    expect(parseListFilters({ status: "X", setor: "abc" }).ignored).toEqual(["setor", "status"]);
  });

  it("monta o endereço omitindo os padrões", () => {
    expect(listFiltersToQuery({ sort: "identificacao", direction: "asc", page: 1 })).toBe("");
    expect(listFiltersToQuery({ q: "x", sort: "ip", direction: "desc", page: 3 })).toBe("?busca=x&ordem=ip&direcao=desc&pagina=3");
  });

  it("ordenação e página não contam como filtro", () => {
    expect(hasActiveFilters({ sort: "ip", direction: "asc", page: 2 })).toBe(false);
    expect(hasActiveFilters({ sort: "ip", direction: "asc", page: 1, sectorId: 1 })).toBe(true);
  });
});

describe("compareIp", () => {
  it("ordena numericamente, IPv4 antes de IPv6", () => {
    expect(["10.0.0.10", "fe80::1", "10.0.0.9", "9.255.0.1"].sort(compareIp)).toEqual(["9.255.0.1", "10.0.0.9", "10.0.0.10", "fe80::1"]);
  });
});
