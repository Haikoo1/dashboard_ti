import { describe, expect, it } from "vitest";
import { checkPrinterHistory, type CheckEvent } from "./history-check";

const event = (type: CheckEvent["type"], extra: Partial<CheckEvent> = {}): CheckEvent => ({ type, fromStatus: null, toStatus: null, changes: null, ...extra });
const move = (de: number, para: number) => event("MOVIMENTACAO", { changes: { setor: { de: { id: de }, para: { id: para } } } });
const history = [
  event("CADASTRO", { toStatus: "ATIVA" }),
  move(1, 2),
  event("STATUS_ALTERADO", { fromStatus: "ATIVA", toStatus: "MANUTENCAO" }),
  move(2, 3),
];

describe("checkPrinterHistory", () => {
  it("histórico coerente com o gravado: sem problemas", () => {
    expect(checkPrinterHistory({ status: "MANUTENCAO", sectorId: 3 }, history)).toEqual([]);
  });

  it("aponta status ou setor gravado diferente do reconstruído", () => {
    expect(checkPrinterHistory({ status: "ATIVA", sectorId: 2 }, history)).toHaveLength(2);
  });

  it("aponta alteração que não parte do valor anterior", () => {
    const broken = [history[0], move(1, 2), move(5, 3), event("STATUS_ALTERADO", { fromStatus: "INATIVA", toStatus: "ATIVA" })];
    expect(checkPrinterHistory({ status: "ATIVA", sectorId: 3 }, broken)).toHaveLength(2);
  });

  it("exige o cadastro como primeiro evento, uma única vez", () => {
    expect(checkPrinterHistory({ status: "ATIVA", sectorId: 1 }, [])).toHaveLength(1);
    expect(checkPrinterHistory({ status: "ATIVA", sectorId: 1 }, [history[0], history[0]])).toHaveLength(1);
  });
});
