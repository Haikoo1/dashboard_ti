// Pesquisa, filtros, ordenação e paginação das impressoras contra o banco de TESTES.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseListFilters } from "@/modules/printers/domain/list-filters";
import { findNetworkDuplicates } from "@/modules/printers/queries/catalog";
import { listPrinters } from "@/modules/printers/queries/list";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { ti: number; rh: number; hp: number; epson: number; tank: number };
beforeAll(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const rh = await db.sector.create({ data: { name: "RH" } });
  const admin = await db.user.create({ data: { name: "Ana", email: "ana@empresa.com", role: "ADMIN", sectorId: ti.id } });
  const hp = await createManufacturer(db, admin.id, { name: "HP" });
  const epson = await createManufacturer(db, admin.id, { name: "Epson" });
  const laser = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "M404" });
  const tank = await createPrinterModel(db, admin.id, { manufacturerId: epson.id, name: "EcoTank L3250" });
  await createPrinter(db, admin.id, { name: "IMP-TI", modelId: laser.id, sectorId: ti.id, ipAddress: "10.0.0.10", assetTag: "PAT-77" });
  const rhPrinter = await createPrinter(db, admin.id, { name: "IMP-RH", modelId: tank.id, sectorId: rh.id, ipAddress: "10.0.0.9", serialNumber: "XYZ1" });
  await createPrinter(db, admin.id, { name: "IMP-SEM-REDE", modelId: laser.id, sectorId: rh.id, macAddress: "AABBCCDDEE01" });
  await changePrinterStatus(db, admin.id, { id: rhPrinter.id, to: "MANUTENCAO", reason: "Fusor" });
  for (let i = 1; i <= 22; i++) await createPrinter(db, admin.id, { name: `LOTE-${String(i).padStart(2, "0")}`, modelId: laser.id, sectorId: ti.id });
  ids = { ti: ti.id, rh: rh.id, hp: hp.id, epson: epson.id, tank: tank.id };
});

const names = async (params: Record<string, string>) => (await listPrinters(db, parseListFilters(params).filters)).items.map((p) => p.name);

describe("listPrinters", () => {
  it("pesquisa por identificação, patrimônio, série, modelo e IP", async () => {
    expect(await names({ busca: "imp-ti" })).toEqual(["IMP-TI"]);
    expect(await names({ busca: "pat-77" })).toEqual(["IMP-TI"]);
    expect(await names({ busca: "xyz" })).toEqual(["IMP-RH"]);
    expect(await names({ busca: "ecotank" })).toEqual(["IMP-RH"]);
    expect(await names({ busca: "10.0.0.9" })).toEqual(["IMP-RH"]);
  });

  it("filtra por setor, fabricante, modelo e status", async () => {
    expect(await names({ setor: String(ids.rh) })).toEqual(["IMP-RH", "IMP-SEM-REDE"]);
    expect(await names({ fabricante: String(ids.epson) })).toEqual(["IMP-RH"]);
    expect(await names({ modelo: String(ids.tank) })).toEqual(["IMP-RH"]);
    expect(await names({ status: "MANUTENCAO" })).toEqual(["IMP-RH"]);
  });

  it("ordena por IP numericamente, deixando quem não tem IP no fim", async () => {
    expect((await names({ ordem: "ip" })).slice(0, 2)).toEqual(["IMP-RH", "IMP-TI"]);
    expect((await names({ ordem: "ip", direcao: "desc" })).slice(0, 2)).toEqual(["IMP-TI", "IMP-RH"]);
  });

  it("pagina de 20 em 20 e corrige página além do fim", async () => {
    const second = await listPrinters(db, parseListFilters({ pagina: "99" }).filters);
    expect(second).toMatchObject({ total: 25, page: 2, pageCount: 2 });
    expect(second.items).toHaveLength(5);
  });

  it("avisa endereço IP ou MAC repetido em outra impressora em uso", async () => {
    const other = await db.printer.findFirstOrThrow({ where: { name: "LOTE-01" } });
    expect(await findNetworkDuplicates(db, { id: other.id, ipAddress: "10.0.0.10", macAddress: "AA:BB:CC:DD:EE:01" })).toEqual([
      { name: "IMP-SEM-REDE", what: "MAC" },
      { name: "IMP-TI", what: "IP" },
    ]);
  });
});
