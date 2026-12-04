import { describe, expect, it } from "vitest";
import { isOpenMaintenance, statusAfterClosing, statusAfterOpening } from "./maintenance";
import { checkMaintenanceHistory } from "./history-check";

describe("manutenção", () => {
  it("aberta e em andamento contam como abertas", () => {
    expect(["ABERTA", "EM_ANDAMENTO", "CONCLUIDA", "CANCELADA"].map((s) => isOpenMaintenance(s as never))).toEqual([true, true, false, false]);
  });

  it("ao abrir, sugere 'em manutenção' só para ativa ou indisponível", () => {
    expect(statusAfterOpening("ATIVA")).toBe("MANUTENCAO");
    expect(statusAfterOpening("INDISPONIVEL")).toBe("MANUTENCAO");
    expect(statusAfterOpening("MANUTENCAO")).toBeNull();
    expect(statusAfterOpening("INATIVA")).toBeNull();
  });

  it("ao encerrar, sugere voltar para ativa só se estava em manutenção e não restou outra aberta", () => {
    expect(statusAfterClosing("MANUTENCAO", 0)).toBe("ATIVA");
    expect(statusAfterClosing("MANUTENCAO", 1)).toBeNull();
    expect(statusAfterClosing("INDISPONIVEL", 0)).toBeNull();
  });
});

describe("checkMaintenanceHistory", () => {
  const open = { type: "MANUTENCAO_ABERTA" } as const;
  const done = { type: "MANUTENCAO_CONCLUIDA" } as const;
  const cancelled = { type: "MANUTENCAO_CANCELADA" } as const;
  const status = { type: "STATUS_ALTERADO" } as const;

  it("íntegro", () => {
    expect(checkMaintenanceHistory({ status: "ABERTA" }, [open, status])).toEqual([]);
    expect(checkMaintenanceHistory({ status: "CONCLUIDA" }, [open, status, done, status])).toEqual([]);
    expect(checkMaintenanceHistory({ status: "CANCELADA" }, [open, cancelled])).toEqual([]);
  });

  it("aponta abertura ausente, encerramento ausente ou sobrando", () => {
    expect(checkMaintenanceHistory({ status: "ABERTA" }, [])).toEqual(["sem o evento de abertura"]);
    expect(checkMaintenanceHistory({ status: "CONCLUIDA" }, [open])).toEqual(["situação gravada difere do histórico"]);
    expect(checkMaintenanceHistory({ status: "ABERTA" }, [open, done])).toEqual(["situação gravada difere do histórico"]);
  });
});
