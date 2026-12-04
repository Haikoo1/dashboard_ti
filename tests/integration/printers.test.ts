// Testes das impressoras (catálogo, cadastro, histórico, status) contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrinterError } from "@/modules/printers/domain/rules";
import { createManufacturer, createPrinterModel, updateManufacturer, updatePrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter, updatePrinter } from "@/modules/printers/service/printer-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

async function expectError(promise: Promise<unknown>, code: PrinterError["code"], field?: string) {
  await expect(promise).rejects.toSatisfy(
    (e: unknown) => e instanceof PrinterError && e.code === code && (field === undefined || e.field === field),
  );
}

async function bootstrap() {
  const ti = await db.sector.create({ data: { name: "TI" } });
  const rh = await db.sector.create({ data: { name: "RH" } });
  const user = (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    db.user.create({ data: { name, email: `${name.toLowerCase()}@empresa.com`, role, sectorId: ti.id } });
  const admin = await user("Ana", "ADMIN");
  const tech = await user("Tiago", "TECNICO");
  const requester = await user("Sol", "SOLICITANTE");
  const hp = await createManufacturer(db, admin.id, { name: "HP" });
  const model = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "LaserJet M404", technology: "LASER", color: "nao" });
  const base = { name: "IMP-01", modelId: model.id, sectorId: ti.id };
  return { ti, rh, admin, tech, requester, hp, model, base };
}

const eventsOf = (printerId: number) => db.printerEvent.findMany({ where: { printerId }, orderBy: { id: "asc" } });

describe("catálogo", () => {
  it("só administradores cadastram; nomes não se repetem, mesmo com outra caixa", async () => {
    const { admin, tech, hp } = await bootstrap();
    await expectError(createManufacturer(db, tech.id, { name: "Brother" }), "SEM_PERMISSAO");
    await expectError(createManufacturer(db, admin.id, { name: " hp " }), "DUPLICADO", "name");
    await expectError(createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "laserjet m404" }), "DUPLICADO", "name");
  });

  it("fabricante ou modelo inativo não recebe novos cadastros", async () => {
    const { admin, hp, model, base } = await bootstrap();
    await updatePrinterModel(db, admin.id, { id: model.id, manufacturerId: hp.id, name: model.name, active: false });
    await expectError(createPrinter(db, admin.id, base), "DADOS_INVALIDOS", "modelId");
    await updateManufacturer(db, admin.id, { id: hp.id, name: "HP", active: false });
    await expectError(createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "Outro" }), "DADOS_INVALIDOS", "manufacturerId");
  });
});

describe("cadastro", () => {
  it("grava a impressora e o evento de cadastro na mesma operação", async () => {
    const { admin, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, { ...base, serialNumber: " br12 " });
    expect(printer).toMatchObject({ name: "IMP-01", serialNumber: "BR12", status: "ATIVA" });
    expect(await eventsOf(printer.id)).toMatchObject([{ type: "CADASTRO", toStatus: "ATIVA", actorId: admin.id }]);
  });

  it("técnico e solicitante não cadastram", async () => {
    const { tech, requester, base } = await bootstrap();
    await expectError(createPrinter(db, tech.id, base), "SEM_PERMISSAO");
    await expectError(createPrinter(db, requester.id, base), "SEM_PERMISSAO");
    expect(await db.printer.count()).toBe(0);
  });

  it("identificação, série e patrimônio não se repetem; sem série pode repetir", async () => {
    const { admin, base } = await bootstrap();
    await createPrinter(db, admin.id, { ...base, serialNumber: "S1", assetTag: "P1" });
    await expectError(createPrinter(db, admin.id, { ...base, name: "imp-01" }), "DUPLICADO", "name");
    await expectError(createPrinter(db, admin.id, { ...base, name: "BB", serialNumber: "s1" }), "DUPLICADO", "serialNumber");
    await expectError(createPrinter(db, admin.id, { ...base, name: "CC", assetTag: "p1" }), "DUPLICADO", "assetTag");
    await createPrinter(db, admin.id, { ...base, name: "DD" });
    await createPrinter(db, admin.id, { ...base, name: "EE" });
    expect(await db.printer.count()).toBe(3);
  });
});

describe("edição e movimentação", () => {
  it("gera um evento por grupo alterado, com antes e depois", async () => {
    const { admin, tech, rh, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await updatePrinter(db, tech.id, { ...base, id: printer.id, sectorId: rh.id, ipAddress: "10.0.0.9", reason: "Mudança de andar" });
    const [, move, network] = await eventsOf(printer.id);
    expect(move).toMatchObject({ type: "MOVIMENTACAO", reason: "Mudança de andar", changes: { setor: { de: { nome: "TI" }, para: { nome: "RH" } } } });
    expect(network).toMatchObject({ type: "REDE_ALTERADA", changes: { ip: { de: null, para: "10.0.0.9" } } });
  });

  it("técnico não altera a identificação; sem alteração é recusado", async () => {
    const { admin, tech, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await expectError(updatePrinter(db, tech.id, { ...base, id: printer.id, assetTag: "P9" }), "SEM_PERMISSAO");
    await expectError(updatePrinter(db, admin.id, { ...base, id: printer.id }), "SEM_ALTERACAO");
    expect(await eventsOf(printer.id)).toHaveLength(1);
  });

  it("recusa gravar sobre uma versão antiga", async () => {
    const { admin, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await updatePrinter(db, admin.id, { ...base, id: printer.id, room: "1", expectedUpdatedAt: printer.updatedAt });
    await expectError(updatePrinter(db, admin.id, { ...base, id: printer.id, room: "2", expectedUpdatedAt: printer.updatedAt }), "CONFLITO");
  });
});

describe("status", () => {
  it("registra anterior, novo, usuário e motivo", async () => {
    const { admin, tech, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await expectError(changePrinterStatus(db, tech.id, { id: printer.id, to: "MANUTENCAO" }), "DADOS_INVALIDOS", "reason");
    await changePrinterStatus(db, tech.id, { id: printer.id, to: "MANUTENCAO", reason: "Fusor" });
    await changePrinterStatus(db, tech.id, { id: printer.id, to: "ATIVA" });
    expect((await eventsOf(printer.id)).slice(1)).toMatchObject([
      { type: "STATUS_ALTERADO", fromStatus: "ATIVA", toStatus: "MANUTENCAO", reason: "Fusor", actorId: tech.id },
      { type: "STATUS_ALTERADO", fromStatus: "MANUTENCAO", toStatus: "ATIVA", reason: null },
    ]);
  });

  it("inativar e reativar são do administrador; inativa só volta para ativa", async () => {
    const { admin, tech, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await expectError(changePrinterStatus(db, tech.id, { id: printer.id, to: "INATIVA", reason: "x" }), "SEM_PERMISSAO");
    await changePrinterStatus(db, admin.id, { id: printer.id, to: "INATIVA", reason: "Baixa" });
    await expectError(changePrinterStatus(db, admin.id, { id: printer.id, to: "MANUTENCAO", reason: "x" }), "TRANSICAO_INVALIDA");
  });
});

describe("integridade no banco", () => {
  it("o histórico não aceita alteração nem exclusão", async () => {
    const { admin, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await expect(db.printerEvent.updateMany({ where: { printerId: printer.id }, data: { reason: "reescrito" } })).rejects.toThrow();
    await expect(db.printerEvent.deleteMany({ where: { printerId: printer.id } })).rejects.toThrow();
    expect(await eventsOf(printer.id)).toHaveLength(1);
  });

  it("referências são protegidas: modelo, setor e impressora com histórico não são excluídos", async () => {
    const { admin, model, ti, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    await expect(db.printerModel.delete({ where: { id: model.id } })).rejects.toThrow();
    await expect(db.sector.delete({ where: { id: ti.id } })).rejects.toThrow();
    await expect(db.printer.delete({ where: { id: printer.id } })).rejects.toThrow();
  });

  it("manutenção concluída exige solução e data coerente", async () => {
    const { admin, base } = await bootstrap();
    const printer = await createPrinter(db, admin.id, base);
    const data = { printerId: printer.id, type: "LIMPEZA" as const, problem: "p", technicianId: admin.id };
    await expect(db.maintenance.create({ data: { ...data, status: "CONCLUIDA", closedAt: new Date() } })).rejects.toThrow();
    await expect(db.maintenance.create({ data: { ...data, openedAt: new Date("2026-02-02"), closedAt: new Date("2026-02-01"), status: "CANCELADA" } })).rejects.toThrow();
  });

  it("compatibilidade de toner: vários por modelo, sem par repetido", async () => {
    const { hp, model } = await bootstrap();
    const toner = (code: string) => db.tonerModel.create({ data: { manufacturerId: hp.id, code, name: code, color: "PRETO" } });
    const [a, b] = [await toner("CF258A"), await toner("CF258X")];
    await db.tonerCompatibility.createMany({ data: [a, b].map((t) => ({ printerModelId: model.id, tonerModelId: t.id })) });
    await expect(db.tonerCompatibility.create({ data: { printerModelId: model.id, tonerModelId: a.id } })).rejects.toThrow();
    await expect(toner("cf258a")).rejects.toThrow();
  });
});
