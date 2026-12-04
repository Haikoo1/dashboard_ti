import { describe, expect, it } from "vitest";
import { buildAlerts, type SupplyFacts } from "./alerts";

const base: SupplyFacts = { supplyId: 1, active: true, quantity: 10, minimum: 2, compatibleModels: 1, installedUnits: 0, recent: 0, previous: 0, hasHistory: true, movements: 0 };
const kinds = (extra: Partial<SupplyFacts>) => buildAlerts([{ ...base, ...extra }]).map((a) => a.kind);

describe("alertas de suprimentos", () => {
  it("estoque normal não gera alerta", () => {
    expect(kinds({})).toEqual([]);
  });

  it("zerado e abaixo do mínimo não se acumulam", () => {
    expect(kinds({ quantity: 0 })).toEqual(["SEM_ESTOQUE"]);
    expect(kinds({ quantity: 2 })).toEqual(["BAIXO"]);
  });

  it("inativo só alerta enquanto estiver associado a alguma impressora", () => {
    expect(kinds({ active: false, quantity: 0 })).toEqual(["INATIVO_ASSOCIADO"]);
    expect(kinds({ active: false, compatibleModels: 0, installedUnits: 1 })).toEqual(["INATIVO_ASSOCIADO"]);
    expect(kinds({ active: false, quantity: 0, compatibleModels: 0 })).toEqual([]);
  });

  it("consumo elevado: acima de 1,5 vez a média dos 90 dias anteriores e com 3 unidades ou mais", () => {
    expect(kinds({ recent: 4, previous: 6 })).toEqual(["CONSUMO_ELEVADO"]); // média 2, limite 3
    expect(kinds({ recent: 3, previous: 6 })).toEqual([]); // exatamente o limite
    expect(kinds({ recent: 2, previous: 0 })).toEqual([]); // poucas unidades
    expect(kinds({ recent: 3, previous: 0 })).toEqual(["CONSUMO_ELEVADO"]);
  });

  it("sem histórico anterior à janela não há base de comparação", () => {
    expect(kinds({ recent: 8, hasHistory: false })).toEqual([]);
  });

  it("movimentação frequente a partir de 10 registros em 30 dias", () => {
    expect(kinds({ movements: 9 })).toEqual([]);
    expect(kinds({ movements: 10 })).toEqual(["MOVIMENTACAO_FREQUENTE"]);
  });

  it("os mais urgentes vêm primeiro", () => {
    const alerts = buildAlerts([
      { ...base, supplyId: 1, movements: 12 },
      { ...base, supplyId: 2, quantity: 1 },
      { ...base, supplyId: 3, quantity: 0 },
    ]);
    expect(alerts.map((a) => a.supplyId)).toEqual([3, 2, 1]);
  });
});
