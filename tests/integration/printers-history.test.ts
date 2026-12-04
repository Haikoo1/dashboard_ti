// Histórico e integridade das impressoras contra o banco de TESTES.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPrinterHistory } from "@/modules/printers/queries/history";
import { checkPrinterIntegrity } from "@/modules/printers/queries/integrity";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter, updatePrinter } from "@/modules/printers/service/printer-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let id = 0;
beforeAll(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const rh = await db.sector.create({ data: { name: "RH" } });
  const admin = await db.user.create({ data: { name: "Ana", email: "ana@empresa.com", role: "ADMIN", sectorId: ti.id } });
  const hp = await createManufacturer(db, admin.id, { name: "HP" });
  const model = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "M404" });
  const base = { name: "IMP-A", modelId: model.id, sectorId: ti.id };
  id = (await createPrinter(db, admin.id, base)).id;
  await updatePrinter(db, admin.id, { ...base, id, sectorId: rh.id, ipAddress: "10.0.0.1", reason: "Mudança" });
  await changePrinterStatus(db, admin.id, { id, to: "MANUTENCAO", reason: "Fusor" });
  // Renomear o setor depois não reescreve o histórico.
  await db.sector.update({ where: { id: rh.id }, data: { name: "Pessoas" } });
});

describe("getPrinterHistory", () => {
  it("do mais recente para o mais antigo, com autor, motivo e nomes da época", async () => {
    const history = await getPrinterHistory(db, id, "tudo");
    expect(history.map((h) => h.kind)).toEqual(["status", "rede", "movimentacao", "cadastro"]);
    expect(history[2]).toMatchObject({ actorName: "Ana", reason: "Mudança", changes: [{ label: "Setor", from: "TI", to: "RH" }] });
  });

  it("filtra por tipo", async () => {
    expect((await getPrinterHistory(db, id, "movimentacoes")).map((h) => h.kind)).toEqual(["rede", "movimentacao"]);
    expect((await getPrinterHistory(db, id, "status")).map((h) => h.kind)).toEqual(["status"]);
  });
});

describe("checkPrinterIntegrity", () => {
  it("aponta gravação feita por fora do service", async () => {
    expect(await checkPrinterIntegrity(db)).toEqual({ printers: 1, events: 4, maintenances: 0, problems: [] });
    await db.printer.update({ where: { id }, data: { status: "ATIVA" } });
    expect((await checkPrinterIntegrity(db)).problems).toEqual([{ name: "IMP-A", problems: ["status gravado difere do histórico"] }]);
  });
});
