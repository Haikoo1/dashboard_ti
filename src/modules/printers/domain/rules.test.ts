import { describe, expect, it } from "vitest";
import { allowedStatusTransitions, canChangeStatus, canOperatePrinters, canRegisterPrinters, requiresStatusReason } from "./rules";

describe("permissões do módulo de impressoras", () => {
  it("administrador cadastra; técnico opera; solicitante não faz nenhum dos dois", () => {
    expect([canRegisterPrinters("ADMIN"), canRegisterPrinters("TECNICO"), canRegisterPrinters("SOLICITANTE")]).toEqual([true, false, false]);
    expect([canOperatePrinters("ADMIN"), canOperatePrinters("TECNICO"), canOperatePrinters("SOLICITANTE")]).toEqual([true, true, false]);
  });
});

describe("status", () => {
  it("ativa, manutenção e indisponível trocam entre si e podem ir para inativa", () => {
    expect(allowedStatusTransitions("ATIVA")).toEqual(["MANUTENCAO", "INDISPONIVEL", "INATIVA"]);
    expect(allowedStatusTransitions("MANUTENCAO")).toEqual(["ATIVA", "INDISPONIVEL", "INATIVA"]);
    expect(allowedStatusTransitions("INDISPONIVEL")).toEqual(["ATIVA", "MANUTENCAO", "INATIVA"]);
  });

  it("inativa só volta para ativa", () => {
    expect(allowedStatusTransitions("INATIVA")).toEqual(["ATIVA"]);
  });

  it("motivo obrigatório ao sair de ativa, ao inativar e ao reativar", () => {
    expect(requiresStatusReason("ATIVA", "MANUTENCAO")).toBe(true);
    expect(requiresStatusReason("INDISPONIVEL", "INATIVA")).toBe(true);
    expect(requiresStatusReason("INATIVA", "ATIVA")).toBe(true);
    expect(requiresStatusReason("MANUTENCAO", "ATIVA")).toBe(false);
    expect(requiresStatusReason("MANUTENCAO", "INDISPONIVEL")).toBe(false);
  });

  it("inativar e reativar são só do administrador; as demais trocas, da equipe", () => {
    expect(canChangeStatus("TECNICO", "ATIVA", "MANUTENCAO")).toBe(true);
    expect(canChangeStatus("TECNICO", "ATIVA", "INATIVA")).toBe(false);
    expect(canChangeStatus("TECNICO", "INATIVA", "ATIVA")).toBe(false);
    expect(canChangeStatus("ADMIN", "INATIVA", "ATIVA")).toBe(true);
    expect(canChangeStatus("SOLICITANTE", "ATIVA", "MANUTENCAO")).toBe(false);
  });
});
