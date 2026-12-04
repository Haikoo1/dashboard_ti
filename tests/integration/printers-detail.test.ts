// Detalhe de uma impressora contra o banco de TESTES.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPrinterDetail, parsePrinterId } from "@/modules/printers/queries/detail";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { createPrinter } from "@/modules/printers/service/printer-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let id = 0;
beforeAll(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const admin = await db.user.create({ data: { name: "Ana", email: "ana@empresa.com", role: "ADMIN", sectorId: ti.id } });
  const hp = await createManufacturer(db, admin.id, { name: "HP" });
  const model = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "M404", technology: "LASER", color: "nao", features: "Duplex" });
  const base = { modelId: model.id, sectorId: ti.id, ipAddress: "10.0.0.1" };
  id = (await createPrinter(db, admin.id, { ...base, name: "IMP-A", responsibleId: admin.id }, { now: new Date("2026-03-10T12:00:00Z") })).id;
  await createPrinter(db, admin.id, { ...base, name: "IMP-B" });
});

describe("getPrinterDetail", () => {
  it("reúne cadastro, modelo, localização, quem cadastrou e endereços repetidos", async () => {
    expect(await getPrinterDetail(db, id)).toMatchObject({
      name: "IMP-A",
      status: "ATIVA",
      model: { name: "M404", technology: "LASER", color: false, features: "Duplex", manufacturer: { name: "HP" } },
      sector: { name: "TI" },
      responsible: { name: "Ana" },
      registeredBy: "Ana",
      createdAt: new Date("2026-03-10T12:00:00Z"),
      duplicates: [{ name: "IMP-B", what: "IP" }],
    });
  });

  it("impressora inexistente: nulo", async () => {
    expect(await getPrinterDetail(db, 999_999)).toBeNull();
  });
});

describe("parsePrinterId", () => {
  it("aceita só números positivos dentro do limite do banco", () => {
    expect(["1", "0", "-1", "abc", "1.5", "99999999999"].map(parsePrinterId)).toEqual([1, null, null, null, null, null]);
  });
});
