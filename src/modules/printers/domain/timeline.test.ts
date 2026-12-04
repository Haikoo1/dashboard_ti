import { describe, expect, it } from "vitest";
import { describePrinterEvent, parseHistoryFilter, type PrinterHistoryEvent } from "./timeline";

const base: PrinterHistoryEvent = { id: 1, type: "CADASTRO", createdAt: new Date(), actorName: "Ana", fromStatus: null, toStatus: "ATIVA", changes: null, reason: null };

describe("describePrinterEvent", () => {
  it("cadastro informa o status inicial", () => {
    expect(describePrinterEvent(base)).toMatchObject({ kind: "cadastro", action: "cadastrou a impressora", changes: [{ label: "Status", from: null, to: "Ativa" }] });
  });

  it("status: anterior, novo e motivo", () => {
    expect(describePrinterEvent({ ...base, type: "STATUS_ALTERADO", fromStatus: "ATIVA", toStatus: "MANUTENCAO", reason: "Fusor" })).toMatchObject({
      kind: "status",
      action: "alterou o status",
      changes: [{ label: "Status", from: "Ativa", to: "Em manutenção" }],
      reason: "Fusor",
    });
  });

  it("movimentação mostra os nomes gravados no evento; vazio vira nulo", () => {
    const changes = { setor: { de: { id: 1, nome: "TI" }, para: { id: 2, nome: "RH" } }, sala: { de: null, para: "3" } };
    expect(describePrinterEvent({ ...base, type: "MOVIMENTACAO", toStatus: null, changes }).changes).toEqual([
      { label: "Setor", from: "TI", to: "RH" },
      { label: "Sala", from: null, to: "3" },
    ]);
  });

  it("conexão aparece com o nome, não com o código", () => {
    expect(describePrinterEvent({ ...base, type: "REDE_ALTERADA", changes: { conexao: { de: "USB", para: "REDE" } } }).changes).toEqual([
      { label: "Conexão", from: "USB", to: "Rede" },
    ]);
  });
});

describe("parseHistoryFilter", () => {
  it("valor desconhecido mostra tudo", () => {
    expect([parseHistoryFilter("status"), parseHistoryFilter("x"), parseHistoryFilter(undefined)]).toEqual(["status", "tudo", "tudo"]);
  });
});
