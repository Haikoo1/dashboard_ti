// Excluir impressoras e catálogo: o que nunca foi usado some do banco; o resto só some das telas.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getCatalog, getListOptions } from "@/modules/printers/queries/catalog";
import { listPrinters } from "@/modules/printers/queries/list";
import { parseListFilters } from "@/modules/printers/domain/list-filters";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { deleteManufacturer, deletePrinter, deletePrinterModel, deleteSupply } from "@/modules/printers/service/exclusion-service";
import { openMaintenance } from "@/modules/printers/service/maintenance-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { listSupplies } from "@/modules/supplies/queries/catalog";
import { parseSupplyFilters } from "@/modules/supplies/domain/list-filters";
import { registerMovement, reverseMovement } from "@/modules/supplies/service/movement-service";
import { registerInitialBalance } from "@/modules/supplies/service/stock-service";
import { createSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; sector: number; hp: number; model: number };

beforeEach(async () => {
  await resetDatabase(db);
  const sector = (await db.sector.create({ data: { name: "TI" } })).id;
  const user = async (name: string, role: "ADMIN" | "TECNICO") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: sector } })).id;
  const admin = await user("ana", "ADMIN");
  const tech = await user("caio", "TECNICO");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const model = (await createPrinterModel(db, admin, { manufacturerId: hp, name: "M404" })).id;
  ids = { admin, tech, sector, hp, model };
});

const printer = () => createPrinter(db, ids.admin, { name: "Recepção", modelId: ids.model, sectorId: ids.sector });
const supply = (code = "A1") => createSupply(db, ids.admin, { manufacturerId: ids.hp, code, color: "PRETO" });
const names = async () => (await listPrinters(db, parseListFilters({}).filters)).items.map((p) => p.name);

describe("excluir impressora", () => {
  it("some da lista, mas o registro e o histórico ficam", async () => {
    const p = await printer();
    await deletePrinter(db, ids.admin, p.id);
    expect(await names()).toEqual([]);
    expect((await db.printer.findUniqueOrThrow({ where: { id: p.id } })).excludedAt).toBeInstanceOf(Date);
    expect(await db.printerEvent.count({ where: { printerId: p.id } })).toBe(1);
  });

  it("excluída não aceita mudança nem nova exclusão", async () => {
    const p = await printer();
    await deletePrinter(db, ids.admin, p.id);
    await expect(changePrinterStatus(db, ids.admin, { id: p.id, to: "INATIVA", reason: "teste" })).rejects.toThrow("excluída");
    await expect(deletePrinter(db, ids.admin, p.id)).rejects.toThrow("excluída");
  });

  it("com manutenção em aberto, recusa", async () => {
    const p = await printer();
    await openMaintenance(db, ids.admin, { printerId: p.id, type: "CORRETIVA", problem: "Não imprime nada." });
    await expect(deletePrinter(db, ids.admin, p.id)).rejects.toThrow("manutenção em aberto");
  });

  it("só o administrador exclui", async () => {
    const p = await printer();
    await expect(deletePrinter(db, ids.tech, p.id)).rejects.toThrow("Somente administradores");
  });
});

describe("excluir modelo e fabricante", () => {
  it("nunca usados são apagados de vez", async () => {
    const epson = await createManufacturer(db, ids.admin, { name: "Epson" });
    const l3250 = await createPrinterModel(db, ids.admin, { manufacturerId: epson.id, name: "L3250" });
    expect(await deletePrinterModel(db, ids.admin, l3250.id)).toBe("apagado");
    expect(await deleteManufacturer(db, ids.admin, epson.id)).toBe("apagado");
    expect(await db.manufacturer.findUnique({ where: { id: epson.id } })).toBeNull();
  });

  it("modelo com impressora em uso é recusado; só com excluídas, é ocultado", async () => {
    const p = await printer();
    await expect(deletePrinterModel(db, ids.admin, ids.model)).rejects.toThrow("impressoras");
    await deletePrinter(db, ids.admin, p.id);
    expect(await deletePrinterModel(db, ids.admin, ids.model)).toBe("ocultado");
    expect((await getCatalog(db)).models).toEqual([]);
    expect((await getListOptions(db)).models).toEqual([]);
  });

  it("fabricante com modelo ou toner à vista é recusado; depois é ocultado", async () => {
    const t = await supply();
    await expect(deleteManufacturer(db, ids.admin, ids.hp)).rejects.toThrow("modelos");
    await deletePrinterModel(db, ids.admin, ids.model);
    await expect(deleteManufacturer(db, ids.admin, ids.hp)).rejects.toThrow("toners");
    await deleteSupply(db, ids.admin, t.id);
    expect(await deleteManufacturer(db, ids.admin, ids.hp)).toBe("ocultado");
    expect((await getCatalog(db)).manufacturers).toEqual([]);
  });
});

describe("excluir toner", () => {
  it("some das listas, fica inativo e registra o evento", async () => {
    const t = await supply();
    await deleteSupply(db, ids.admin, t.id);
    expect((await listSupplies(db, { ...parseSupplyFilters({}), status: "todos" })).total).toBe(0);
    expect((await getCatalog(db)).toners).toEqual([]);
    expect(await db.tonerModel.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ active: false });
    expect(await db.supplyEvent.count({ where: { supplyId: t.id, type: "DESATIVADO" } })).toBe(1);
  });

  it("excluído não volta a ter saldo por estorno de saída antiga", async () => {
    const t = await supply();
    await registerInitialBalance(db, ids.admin, { supplyId: t.id, quantity: 1 });
    const out = await registerMovement(db, ids.admin, { supplyId: t.id, type: "DESCARTE", quantity: 1, discardReason: "DANIFICADO", reason: "Caixa amassada." });
    await deleteSupply(db, ids.admin, t.id);
    await expect(reverseMovement(db, ids.admin, { movementId: out.id, reason: "Lançado errado." })).rejects.toThrow("excluído");
  });

  it("com saldo em estoque, recusa", async () => {
    const t = await supply();
    await registerInitialBalance(db, ids.admin, { supplyId: t.id, quantity: 2 });
    await expect(deleteSupply(db, ids.admin, t.id)).rejects.toThrow("estoque");
  });
});
