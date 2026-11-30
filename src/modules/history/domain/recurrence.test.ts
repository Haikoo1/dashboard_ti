import { describe, expect, it } from "vitest";
import { formatMonth, groupRecurring, monthOf, similarity, titleTokens, type RecurrenceTicket } from "./recurrence";
import { parseRecurrenceFilters, recurrenceFiltersToQuery, recurrenceWindow } from "./recurrence-filters";

let id = 0;
function ticket(title: string, openedAt: string, categoryName = "Impressoras", sectorName = "Financeiro"): RecurrenceTicket {
  id += 1;
  const at = new Date(openedAt);
  return { id, number: `PR-2026-${String(id).padStart(4, "0")}`, title, openedAt: at, sectorName, categoryName, month: monthOf(at) };
}

describe("palavras do título", () => {
  it("ignora acentos, maiúsculas, palavras vazias e variações simples", () => {
    expect(titleTokens("Impressora NÃO imprime")).toEqual(["impre", "impri"]);
    expect(titleTokens("Impressoras não imprimem")).toEqual(["impre", "impri"]);
    expect(titleTokens("Caixa de e-mail cheia")).toEqual(titleTokens("caixa de email cheia"));
    expect(titleTokens("de a o")).toEqual([]);
  });
  it("semelhança (Jaccard)", () => {
    expect(similarity(["a", "b"], ["a", "b"])).toBe(1);
    expect(similarity(["a", "b"], ["a", "c"])).toBeCloseTo(1 / 3);
    expect(similarity([], [])).toBe(0);
  });
});

describe("agrupamento de problemas recorrentes", () => {
  it("junta títulos semelhantes; mesma categoria não basta", () => {
    const list = [
      ticket("Impressora não imprime", "2026-03-02T12:00:00Z", "Impressoras", "Financeiro"),
      ticket("Impressoras não imprimem", "2026-03-10T12:00:00Z", "Impressoras", "RH"),
      ticket("IMPRESSORA NAO IMPRIME!", "2026-04-01T12:00:00Z", "Hardware", "Financeiro"),
      // Mesma categoria, problema diferente: não entra no grupo.
      ticket("Papel atolado na impressora", "2026-03-05T12:00:00Z", "Impressoras", "Financeiro"),
      ticket("Toner acabando", "2026-03-06T12:00:00Z", "Impressoras", "Financeiro"),
    ];
    const groups = groupRecurring(list, 2);
    expect(groups).toHaveLength(1);
    const [g] = groups;
    expect(g).toMatchObject({ count: 3, label: "Impressora não imprime", firstAt: list[0].openedAt, lastAt: list[2].openedAt });
    expect(g.tickets.map((t) => t.title)).not.toContain("Papel atolado na impressora");
    expect(g.sectors).toEqual([
      { name: "Financeiro", count: 2 },
      { name: "RH", count: 1 },
    ]);
    expect(g.categories.map((c) => c.name)).toEqual(["Impressoras", "Hardware"]);
    expect(g.peak).toEqual({ month: "2026-03", count: 2 });
    expect(g.monthly).toEqual([
      { month: "2026-03", count: 2 },
      { month: "2026-04", count: 1 },
    ]);
  });

  it("mínimo de ocorrências e ordem (mais ocorrências primeiro); resultado determinístico", () => {
    const list = [
      ticket("VPN não conecta", "2026-03-01T12:00:00Z"),
      ticket("VPN nao conecta", "2026-03-02T12:00:00Z"),
      ticket("Usuário bloqueado", "2026-03-03T12:00:00Z"),
      ticket("Usuários bloqueados", "2026-03-04T12:00:00Z"),
      ticket("Usuario bloqueado", "2026-03-05T12:00:00Z"),
      ticket("Monitor sem imagem", "2026-03-06T12:00:00Z"),
    ];
    // Nome: em empate, o título registrado primeiro.
    expect(groupRecurring(list, 2).map((g) => [g.label, g.count])).toEqual([
      ["Usuário bloqueado", 3],
      ["VPN não conecta", 2],
    ]);
    expect(groupRecurring(list, 3).map((g) => g.count)).toEqual([3]);
    expect(groupRecurring([...list].reverse(), 2).map((g) => g.count)).toEqual([3, 2]);
  });

  it("mês no horário de Brasília e nome do mês", () => {
    expect(monthOf(new Date("2026-04-01T02:00:00Z"))).toBe("2026-03"); // 31/03 23h em Brasília
    expect(formatMonth("2026-03")).toBe("mar/2026");
  });
});

describe("filtros da recorrência", () => {
  it("padrões, validação e endereço", () => {
    const { filters, ignored } = parseRecurrenceFilters({ periodo: "6m", minimo: "1", categoria: "2" });
    expect(filters).toEqual({ period: "6m", min: 3, categoryId: 2 });
    expect(ignored).toEqual(["minimo"]);
    expect(recurrenceFiltersToQuery(filters)).toBe("?periodo=6m&categoria=2");
    expect(recurrenceFiltersToQuery(parseRecurrenceFilters({}).filters)).toBe("");
  });

  it("janela: período até agora, datas personalizadas em dias inteiros, ou todo o histórico", () => {
    const now = new Date("2026-03-18T15:00:00Z"); // 18/03 12h em Brasília
    const w3 = recurrenceWindow(parseRecurrenceFilters({ periodo: "3m" }).filters, now);
    expect(w3.start?.toISOString()).toBe("2025-12-18T03:00:00.000Z");
    expect(w3.end).toBe(now);
    const custom = recurrenceWindow(parseRecurrenceFilters({ de: "2026-01-01", ate: "2026-01-31" }).filters, now);
    expect(custom).toEqual({ start: new Date("2026-01-01T03:00:00Z"), end: new Date("2026-02-01T03:00:00Z"), custom: true });
    expect(recurrenceWindow(parseRecurrenceFilters({ periodo: "tudo" }).filters, now).start).toBeNull();
  });
});
