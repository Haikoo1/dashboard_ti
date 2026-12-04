import { describe, expect, it } from "vitest";
import { attentionList, groupPrinters, type OverviewPrinter, type OverviewTicket } from "./overview";

const NOW = new Date("2026-03-18T15:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const ticket = (over: Partial<OverviewTicket> = {}): OverviewTicket => ({ status: "ABERTO", openedAt: days(-1), dueAt: days(1), critical: false, ...over });
const printer = (id: number, over: Partial<OverviewPrinter> = {}): OverviewPrinter => ({
  id,
  name: `IMP-${id}`,
  status: "ATIVA",
  sector: { id: 1, name: "TI" },
  manufacturer: { id: 1, name: "HP" },
  model: { id: 1, name: "HP M404" },
  tickets: [],
  ...over,
});
const reasons = (p: OverviewPrinter) => attentionList([p], NOW)[0]?.reasons ?? [];

describe("precisa de atenção", () => {
  it("em manutenção ou indisponível", () => {
    expect(reasons(printer(1, { status: "MANUTENCAO" }))).toEqual(["Em manutenção"]);
    expect(reasons(printer(1, { status: "INDISPONIVEL" }))).toEqual(["Indisponível"]);
  });

  it("PR atrasado ou crítico só conta enquanto está em atendimento", () => {
    const late = ticket({ dueAt: days(-1) });
    expect(reasons(printer(1, { tickets: [late] }))).toEqual(["1 PR atrasado"]);
    expect(reasons(printer(1, { tickets: [ticket({ critical: true, status: "PENDENTE" }), ticket({ critical: true })] }))).toEqual(["2 PRs críticos em aberto"]);
    expect(reasons(printer(1, { tickets: [ticket({ status: "CONCLUIDO", dueAt: days(-1), critical: true })] }))).toEqual([]);
  });

  it("3 ou mais PRs abertos nos últimos 90 dias; cancelados e antigos não contam", () => {
    const done = (openedAt: Date) => ticket({ status: "CONCLUIDO", openedAt });
    expect(reasons(printer(1, { tickets: [done(days(-1)), done(days(-45)), done(days(-90))] }))).toEqual(["3 PRs nos últimos 90 dias"]);
    expect(reasons(printer(1, { tickets: [done(days(-1)), done(days(-45)), done(days(-91))] }))).toEqual([]);
    expect(reasons(printer(1, { tickets: [done(days(-1)), done(days(-2)), ticket({ status: "CANCELADO" })] }))).toEqual([]);
  });

  it("impressora inativa fica de fora; a mais grave vem primeiro", () => {
    const list = attentionList(
      [
        printer(1, { status: "INATIVA", tickets: [ticket({ dueAt: days(-1) })] }),
        printer(2, { status: "MANUTENCAO" }),
        printer(3, { status: "INDISPONIVEL", tickets: [ticket({ dueAt: days(-1) })] }),
        printer(4),
      ],
      NOW,
    );
    expect(list.map((p) => p.id)).toEqual([3, 2]);
  });
});

describe("agrupamento", () => {
  it("conta por chave, do maior para o menor e depois por nome", () => {
    const rh = { id: 2, name: "RH" };
    const list = [printer(1), printer(2, { sector: rh }), printer(3, { sector: rh }), printer(4, { sector: { id: 3, name: "Almoxarifado" } })];
    expect(groupPrinters(list, (p) => p.sector).map((g) => [g.name, g.count])).toEqual([["RH", 2], ["Almoxarifado", 1], ["TI", 1]]);
  });
});
