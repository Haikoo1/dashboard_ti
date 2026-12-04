// Toners e compatibilidade (catálogo e aba Suprimentos) contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getCatalog, getPrinterSupplies } from "@/modules/printers/queries/catalog";
import { createManufacturer, createPrinterModel, updatePrinterModel } from "@/modules/printers/service/catalog-service";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { addTonerCompatibility, updateTonerCompatibility } from "@/modules/supplies/service/compatibility-service";
import { createSupply as createTonerModel, updateSupply as updateTonerModel } from "@/modules/supplies/service/supply-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

async function expectError(promise: Promise<unknown>, code: SupplyError["code"], field?: string) {
  await expect(promise).rejects.toSatisfy(
    (e: unknown) => e instanceof SupplyError && e.code === code && (field === undefined || e.field === field),
  );
}

async function bootstrap() {
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    db.user.create({ data: { name, email: `${name.toLowerCase()}@empresa.com`, role, sectorId: ti.id } });
  const admin = await user("Ana", "ADMIN");
  const tech = await user("Tiago", "TECNICO");
  const hp = await createManufacturer(db, admin.id, { name: "HP" });
  const model = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "LaserJet M404" });
  const other = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "LaserJet M428" });
  const toner = await createTonerModel(db, admin.id, { manufacturerId: hp.id, code: " cf258a ", color: "PRETO", yieldPages: "3000", description: "" });
  return { admin, tech, hp, model, other, toner };
}

describe("modelos de toner", () => {
  it("grava código em maiúsculas, rendimento numérico e vazio como nulo", async () => {
    const { toner } = await bootstrap();
    expect(toner).toMatchObject({ code: "CF258A", yieldPages: 3000, description: null, active: true });
  });

  it("só administradores; código não se repete no mesmo fabricante", async () => {
    const { admin, tech, hp, toner } = await bootstrap();
    await expectError(createTonerModel(db, tech.id, { manufacturerId: hp.id, code: "X1", color: "PRETO" }), "SEM_PERMISSAO");
    await expectError(updateTonerModel(db, tech.id, { id: toner.id, manufacturerId: hp.id, code: "CF258A", color: "PRETO", active: false }), "SEM_PERMISSAO");
    await expectError(createTonerModel(db, admin.id, { manufacturerId: hp.id, code: "Cf258A", color: "PRETO" }), "DUPLICADO", "code");
    const brother = await createManufacturer(db, admin.id, { name: "Brother" });
    await expect(createTonerModel(db, admin.id, { manufacturerId: brother.id, code: "CF258A", color: "PRETO" })).resolves.toBeTruthy();
  });

  it("valida código, cor e rendimento", async () => {
    const { admin, hp } = await bootstrap();
    const base = { manufacturerId: hp.id, code: "X1", color: "PRETO" as const };
    await expectError(createTonerModel(db, admin.id, { ...base, code: " " }), "DADOS_INVALIDOS", "code");
    await expectError(createTonerModel(db, admin.id, { ...base, color: "" as never }), "DADOS_INVALIDOS", "color");
    await expectError(createTonerModel(db, admin.id, { ...base, yieldPages: "0" }), "DADOS_INVALIDOS", "yieldPages");
    await expectError(createTonerModel(db, admin.id, { ...base, yieldPages: "1,5" }), "DADOS_INVALIDOS", "yieldPages");
  });
});

describe("compatibilidade por modelo de impressora", () => {
  it("um toner serve a vários modelos e um modelo aceita vários toners", async () => {
    const { admin, hp, model, other, toner } = await bootstrap();
    const xl = await createTonerModel(db, admin.id, { manufacturerId: hp.id, code: "CF258X", color: "PRETO" });
    await addTonerCompatibility(db, admin.id, { printerModelId: model.id, tonerModelId: toner.id });
    await addTonerCompatibility(db, admin.id, { printerModelId: other.id, tonerModelId: toner.id });
    await addTonerCompatibility(db, admin.id, { printerModelId: model.id, tonerModelId: xl.id, notes: "Alta capacidade" });
    expect((await getPrinterSupplies(db, model.id)).map((s) => s.tonerModel.code)).toEqual(["CF258A", "CF258X"]);
    expect((await getPrinterSupplies(db, other.id)).map((s) => s.tonerModel.code)).toEqual(["CF258A"]);
    const catalog = await getCatalog(db);
    expect(catalog.toners.map((t) => [t.code, t._count.printers])).toEqual([["CF258A", 2], ["CF258X", 1]]);
    expect(catalog.compatibilities).toHaveLength(3);
  });

  it("desfazer desativa (não exclui) e vincular de novo reativa o mesmo registro", async () => {
    const { admin, tech, model, toner } = await bootstrap();
    const pair = { printerModelId: model.id, tonerModelId: toner.id };
    const link = await addTonerCompatibility(db, admin.id, pair);
    await expectError(addTonerCompatibility(db, admin.id, pair), "DUPLICADO", "tonerModelId");
    await expectError(updateTonerCompatibility(db, tech.id, { id: link.id, active: false }), "SEM_PERMISSAO");
    await updateTonerCompatibility(db, admin.id, { id: link.id, active: false });
    expect(await getPrinterSupplies(db, model.id)).toEqual([]);
    expect(await db.tonerCompatibility.count()).toBe(1);
    const again = await addTonerCompatibility(db, admin.id, { ...pair, notes: "voltou" });
    expect(again).toMatchObject({ id: link.id, active: true, notes: "voltou" });
  });

  it("toner ou modelo inativo não recebe vínculo novo nem reativação; o existente continua visível", async () => {
    const { admin, tech, hp, model, other, toner } = await bootstrap();
    await expectError(addTonerCompatibility(db, tech.id, { printerModelId: model.id, tonerModelId: toner.id }), "SEM_PERMISSAO");
    const link = await addTonerCompatibility(db, admin.id, { printerModelId: model.id, tonerModelId: toner.id });
    await updatePrinterModel(db, admin.id, { id: other.id, manufacturerId: hp.id, name: other.name, active: false });
    await expectError(addTonerCompatibility(db, admin.id, { printerModelId: other.id, tonerModelId: toner.id }), "DADOS_INVALIDOS", "printerModelId");
    await updateTonerModel(db, admin.id, { id: toner.id, manufacturerId: hp.id, code: toner.code, color: "PRETO", active: false });
    expect((await getPrinterSupplies(db, model.id)).map((s) => s.tonerModel.active)).toEqual([false]);
    await updateTonerCompatibility(db, admin.id, { id: link.id, active: false });
    await expectError(updateTonerCompatibility(db, admin.id, { id: link.id, active: true }), "DADOS_INVALIDOS", "tonerModelId");
  });
});
