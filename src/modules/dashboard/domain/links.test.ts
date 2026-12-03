import { describe, expect, it } from "vitest";
import { historyStatsHref, indicatorLinks } from "./links";
import { resolvePeriod } from "./period";

// Quarta-feira, 18/03/2026, 12:00 em Brasília.
const NOW = new Date("2026-03-18T15:00:00Z");

describe("indicatorLinks", () => {
  it("período até hoje: todos os cards levam à listagem", () => {
    const links = indicatorLinks(resolvePeriod({ periodo: "7d" }, NOW));
    expect(links).toEqual({
      registered: "/prs?aberto_de=2026-03-12&aberto_ate=2026-03-18",
      concluded: "/prs?concluido_de=2026-03-12&concluido_ate=2026-03-18",
      open: "/prs?status=ABERTO",
      inProgress: "/prs?status=EM_ANDAMENTO",
      pending: "/prs?status=PENDENTE",
      overdue: "/prs?situacao=atrasado",
    });
  });

  it("período personalizado no passado: cards de situação não viram link", () => {
    const links = indicatorLinks(resolvePeriod({ periodo: "personalizado", de: "2026-02-01", ate: "2026-02-28" }, NOW));
    expect(links).toMatchObject({
      registered: "/prs?aberto_de=2026-02-01&aberto_ate=2026-02-28",
      concluded: "/prs?concluido_de=2026-02-01&concluido_ate=2026-02-28",
      open: null,
      inProgress: null,
      pending: null,
      overdue: null,
    });
  });

  it("período personalizado que inclui hoje termina agora: situação vira link", () => {
    const links = indicatorLinks(resolvePeriod({ periodo: "personalizado", de: "2026-03-01", ate: "2026-03-18" }, NOW));
    expect(links.overdue).toBe("/prs?situacao=atrasado");
  });
});

describe("historyStatsHref", () => {
  it("mesmo período na análise histórica: 30/90 dias e ano direto; os demais como personalizado", () => {
    expect(historyStatsHref(resolvePeriod({ periodo: "30d" }, NOW))).toBe("/historico/estatisticas?periodo=30d");
    expect(historyStatsHref(resolvePeriod({ periodo: "ano" }, NOW))).toBe("/historico/estatisticas?periodo=ano");
    expect(historyStatsHref(resolvePeriod({ periodo: "7d" }, NOW))).toBe("/historico/estatisticas?periodo=personalizado&de=2026-03-12&ate=2026-03-18");
    expect(historyStatsHref(resolvePeriod({ periodo: "personalizado", de: "2026-02-01", ate: "2026-02-28" }, NOW))).toBe(
      "/historico/estatisticas?periodo=personalizado&de=2026-02-01&ate=2026-02-28",
    );
  });
});
