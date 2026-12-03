import { describe, expect, it } from "vitest";
import { comparePeriods, type PeriodTotals } from "./stats-compare";
import { monthsOf, parseStatsFilters, resolveComparison, resolveStatsPeriod, statsFiltersToQuery } from "./stats-period";

// Quarta-feira, 18/03/2026, 12:00 em Brasília.
const NOW = new Date("2026-03-18T15:00:00Z");
const iso = (d: Date) => d.toISOString();

describe("período das estatísticas", () => {
  it("lê os filtros com padrões e monta o endereço", () => {
    const { filters, ignored } = parseStatsFilters({ periodo: "6m", comparar: "ano", a_de: "2026-13-01" });
    expect(filters).toEqual({ period: "6m", compare: "ano" });
    expect(ignored).toEqual(["a_de"]);
    expect(statsFiltersToQuery(filters)).toBe("?periodo=6m&comparar=ano");
    expect(statsFiltersToQuery(parseStatsFilters({}).filters)).toBe("");
  });

  it("30/90 dias e ano usam o cálculo do Dashboard; 6 e 12 meses, últimos N dias", () => {
    const w = (q: Record<string, string>) => resolveStatsPeriod(parseStatsFilters(q).filters, NOW).window;
    expect(iso(w({ periodo: "30d" }).start)).toBe("2026-02-17T03:00:00.000Z");
    expect(iso(w({ periodo: "ano" }).start)).toBe("2026-01-01T03:00:00.000Z");
    expect(iso(w({ periodo: "6m" }).start)).toBe("2025-09-18T03:00:00.000Z"); // 182 dias, contando hoje
    expect(iso(w({ periodo: "12m" }).start)).toBe("2025-03-19T03:00:00.000Z"); // 365 dias
    expect(w({}).end).toBe(NOW);
  });

  it("personalizado: dias inteiros; inválido volta para 12 meses com o motivo", () => {
    const ok = resolveStatsPeriod(parseStatsFilters({ periodo: "personalizado", de: "2026-01-01", ate: "2026-01-31" }).filters, NOW);
    expect(ok.error).toBeNull();
    expect([iso(ok.window.start), iso(ok.window.end)]).toEqual(["2026-01-01T03:00:00.000Z", "2026-02-01T03:00:00.000Z"]);
    const future = resolveStatsPeriod(parseStatsFilters({ periodo: "personalizado", de: "2026-03-01", ate: "2026-04-01" }).filters, NOW);
    expect(future.error).toMatch(/futuro.*12 meses/);
    const missing = resolveStatsPeriod(parseStatsFilters({ periodo: "personalizado" }).filters, NOW);
    expect(missing.error).toMatch(/Informe as duas datas/);
  });

  it("meses da janela, sem lacunas", () => {
    expect(monthsOf({ start: new Date("2025-11-20T03:00:00Z"), end: new Date("2026-02-01T03:00:00Z") })).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
    ]);
  });
});

describe("janelas da comparação", () => {
  const cmp = (q: Record<string, string>, now = NOW) => resolveComparison(parseStatsFilters(q).filters, now);

  it("mês, trimestre e ano: mesmo tempo decorrido no período anterior", () => {
    const m = cmp({});
    expect([iso(m.current.start), iso(m.current.end)]).toEqual(["2026-03-01T03:00:00.000Z", iso(NOW)]);
    // 17 dias e 12h depois de 01/02: 18/02 12h.
    expect([iso(m.previous.start), iso(m.previous.end)]).toEqual(["2026-02-01T03:00:00.000Z", "2026-02-18T15:00:00.000Z"]);
    const q = cmp({ comparar: "trimestre" });
    expect([iso(q.current.start), iso(q.previous.start)]).toEqual(["2026-01-01T03:00:00.000Z", "2025-10-01T03:00:00.000Z"]);
    const y = cmp({ comparar: "ano" });
    expect(iso(y.previous.start)).toBe("2025-01-01T03:00:00.000Z");
  });

  it("janeiro compara com dezembro do ano anterior", () => {
    const jan = cmp({}, new Date("2026-01-10T15:00:00Z"));
    expect(iso(jan.previous.start)).toBe("2025-12-01T03:00:00.000Z");
  });

  it("personalizado: dois períodos livres; incompleto volta para mês × mês anterior", () => {
    const ok = cmp({ comparar: "personalizado", a_de: "2026-02-01", a_ate: "2026-02-28", b_de: "2025-02-01", b_ate: "2025-02-28" });
    expect(ok.error).toBeNull();
    expect([iso(ok.current.start), iso(ok.previous.start)]).toEqual(["2026-02-01T03:00:00.000Z", "2025-02-01T03:00:00.000Z"]);
    const bad = cmp({ comparar: "personalizado", a_de: "2026-02-01" });
    expect(bad.error).toMatch(/dois períodos/);
    expect(iso(bad.current.start)).toBe("2026-03-01T03:00:00.000Z");
  });
});

describe("comparação de períodos", () => {
  const totals = (over: Partial<PeriodTotals>): PeriodTotals => ({
    registered: 0,
    concluded: 0,
    cancelled: 0,
    reopened: 0,
    avgResolutionMinutes: null,
    onTimePercent: null,
    byCategory: [],
    ...over,
  });

  it("calcula variações, pontos percentuais e categorias", () => {
    const r = comparePeriods(
      totals({ registered: 12, concluded: 10, avgResolutionMinutes: 90, onTimePercent: 80, byCategory: [{ name: "Hardware", registered: 7 }, { name: "Rede", registered: 5 }] }),
      totals({ registered: 10, concluded: 8, avgResolutionMinutes: 120, onTimePercent: 75, byCategory: [{ name: "Hardware", registered: 4 }, { name: "E-mail", registered: 6 }] }),
    );
    expect(r.sufficient).toBe(true);
    expect(r.registered).toMatchObject({ current: 12, previous: 10, delta: 2, deltaPercent: 20 });
    expect(r.avgResolution).toMatchObject({ delta: -30 });
    expect(r.onTimePoints).toEqual({ current: 80, previous: 75, delta: 5 });
    expect(r.categories).toEqual([
      { name: "Hardware", current: 7, previous: 4, delta: 3 },
      { name: "Rede", current: 5, previous: 0, delta: 5 },
      { name: "E-mail", current: 0, previous: 6, delta: -6 },
    ]);
  });

  it("sem dados no período de comparação: nenhuma variação", () => {
    const r = comparePeriods(totals({ registered: 5, concluded: 3, avgResolutionMinutes: 60, onTimePercent: 100 }), totals({}));
    expect(r.sufficient).toBe(false);
    expect(r.registered).toMatchObject({ current: 5, previous: null, deltaPercent: null });
    expect(r.avgResolution).toBeNull();
    expect(r.onTimePoints).toBeNull();
    expect(r.categories).toEqual([]);
  });
});
