import { describe, expect, it } from "vitest";
import { diffPrinter, type PrinterSnapshot } from "./changes";

const base: PrinterSnapshot = {
  name: "IMP-01",
  model: { id: 1, nome: "HP M404" },
  serialNumber: null,
  assetTag: null,
  sector: { id: 1, nome: "TI" },
  location: null,
  room: null,
  responsible: null,
  ipAddress: "10.0.0.1",
  hostname: null,
  macAddress: null,
  connection: "REDE",
  port: null,
  technicalInfo: null,
  notes: null,
};

describe("diffPrinter", () => {
  it("sem diferença: nenhum evento", () => {
    expect(diffPrinter(base, { ...base })).toEqual({ events: [], identificationChanged: false });
  });

  it("separa dados, movimentação e rede, com antes e depois", () => {
    const result = diffPrinter(base, {
      ...base,
      assetTag: "P1",
      sector: { id: 2, nome: "RH" },
      room: "Sala 3",
      ipAddress: "10.0.0.2",
    });
    expect(result.events).toEqual([
      { type: "DADOS_ALTERADOS", changes: { patrimonio: { de: null, para: "P1" } } },
      { type: "MOVIMENTACAO", changes: { setor: { de: { id: 1, nome: "TI" }, para: { id: 2, nome: "RH" } }, sala: { de: null, para: "Sala 3" } } },
      { type: "REDE_ALTERADA", changes: { ip: { de: "10.0.0.1", para: "10.0.0.2" } } },
    ]);
    expect(result.identificationChanged).toBe(true);
  });

  it("informações técnicas e observações não são identificação", () => {
    const result = diffPrinter(base, { ...base, notes: "bandeja 2 com defeito" });
    expect(result.events.map((e) => e.type)).toEqual(["DADOS_ALTERADOS"]);
    expect(result.identificationChanged).toBe(false);
  });

  it("referência compara pelo id: renomear o setor não é movimentação", () => {
    expect(diffPrinter(base, { ...base, sector: { id: 1, nome: "Tecnologia" } }).events).toEqual([]);
  });
});
