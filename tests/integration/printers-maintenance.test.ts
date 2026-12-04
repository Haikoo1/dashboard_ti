// Manutenções de impressoras contra o banco de TESTES.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPrinterHistory } from "@/modules/printers/queries/history";
import { checkPrinterIntegrity } from "@/modules/printers/queries/integrity";
import { listMaintenances } from "@/modules/printers/queries/maintenance";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { cancelMaintenance, concludeMaintenance, openMaintenance, updateMaintenance } from "@/modules/printers/service/maintenance-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let admin = 0;
let tech = 0;
let requester = 0;
let printerId = 0;
let modelId = 0;
let sectorId = 0;
let count = 0;

beforeAll(async () => {
  await resetDatabase(db);
  sectorId = (await db.sector.create({ data: { name: "TI" } })).id;
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@empresa.com`, role, sectorId } })).id;
  admin = await user("Ana", "ADMIN");
  tech = await user("Bruno", "TECNICO");
  requester = await user("Carla", "SOLICITANTE");
  const hp = await createManufacturer(db, admin, { name: "HP" });
  modelId = (await createPrinterModel(db, admin, { manufacturerId: hp.id, name: "M404" })).id;
});

beforeEach(async () => {
  printerId = (await createPrinter(db, admin, { name: `IMP-${++count}`, modelId, sectorId })).id;
});

const printerStatus = async () => (await db.printer.findUniqueOrThrow({ where: { id: printerId } })).status;
const input = () => ({ printerId, type: "CORRETIVA" as const, problem: "Atolando papel", technicianId: tech });

describe("openMaintenance", () => {
  it("grava a manutenção e o evento; sem marcar a caixa, o status não muda", async () => {
    const m = await openMaintenance(db, tech, input());
    expect(m).toMatchObject({ status: "ABERTA", closedAt: null, technicianId: tech });
    expect(await printerStatus()).toBe("ATIVA");
    const [event] = await getPrinterHistory(db, printerId, "manutencoes");
    expect(event).toMatchObject({ kind: "manutencao", actorName: "Bruno" });
    expect(event.changes).toContainEqual({ label: "Problema", from: null, to: "Atolando papel" });
    expect(event.changes).toContainEqual({ label: "Tipo", from: null, to: "Corretiva" });
  });

  it("com a caixa marcada, muda o status e registra o motivo", async () => {
    const m = await openMaintenance(db, tech, { ...input(), changeStatus: true });
    expect(await printerStatus()).toBe("MANUTENCAO");
    const event = await db.printerEvent.findFirstOrThrow({ where: { printerId, type: "STATUS_ALTERADO" } });
    expect(event).toMatchObject({ maintenanceId: m.id, fromStatus: "ATIVA", toStatus: "MANUTENCAO", reason: "Manutenção aberta: Atolando papel" });
  });

  it("recusa solicitante, técnico inválido, problema vazio e impressora inativa, sem gravar nada", async () => {
    await expect(openMaintenance(db, requester, input())).rejects.toMatchObject({ code: "SEM_PERMISSAO" });
    await expect(openMaintenance(db, tech, { ...input(), technicianId: requester })).rejects.toMatchObject({ field: "technicianId" });
    await expect(openMaintenance(db, tech, { ...input(), problem: "  " })).rejects.toMatchObject({ field: "problem" });
    await changePrinterStatus(db, admin, { id: printerId, to: "INATIVA", reason: "Baixa" });
    await expect(openMaintenance(db, tech, input())).rejects.toMatchObject({ code: "TRANSICAO_INVALIDA" });
    expect(await db.maintenance.count({ where: { printerId } })).toBe(0);
  });
});

describe("updateMaintenance", () => {
  it("registra antes e depois; sem mudança e voltar para aberta são recusados", async () => {
    const m = await openMaintenance(db, tech, input());
    const base = { id: m.id, type: "CORRETIVA" as const, problem: "Atolando papel", technicianId: tech };
    await expect(updateMaintenance(db, tech, { ...base, status: "ABERTA" })).rejects.toMatchObject({ code: "SEM_ALTERACAO" });
    const updated = await updateMaintenance(db, tech, { ...base, status: "EM_ANDAMENTO", diagnosis: "Rolete gasto", technicianId: admin });
    const [event] = await getPrinterHistory(db, printerId, "manutencoes");
    // O banco não preserva a ordem das chaves.
    expect(event.changes).toHaveLength(3);
    expect(event.changes).toEqual(
      expect.arrayContaining([
        { label: "Situação", from: "Aberta", to: "Em andamento" },
        { label: "Técnico", from: "Bruno", to: "Ana" },
        { label: "Diagnóstico", from: null, to: "Rolete gasto" },
      ]),
    );
    await expect(updateMaintenance(db, tech, { ...base, status: "ABERTA", expectedUpdatedAt: updated.updatedAt })).rejects.toMatchObject({ code: "TRANSICAO_INVALIDA" });
    await expect(updateMaintenance(db, tech, { ...base, status: "EM_ANDAMENTO", expectedUpdatedAt: m.updatedAt })).rejects.toMatchObject({ code: "CONFLITO" });
  });
});

describe("encerramento", () => {
  it("concluir exige solução, pode reativar a impressora e fecha para novas alterações", async () => {
    const m = await openMaintenance(db, tech, { ...input(), changeStatus: true });
    await expect(concludeMaintenance(db, tech, { id: m.id, solution: " " })).rejects.toMatchObject({ field: "solution" });
    const done = await concludeMaintenance(db, tech, { id: m.id, solution: "Troca do rolete", changeStatus: true });
    expect(done.status).toBe("CONCLUIDA");
    expect(done.closedAt).not.toBeNull();
    expect(await printerStatus()).toBe("ATIVA");
    await expect(concludeMaintenance(db, tech, { id: m.id, solution: "De novo" })).rejects.toMatchObject({ code: "TRANSICAO_INVALIDA" });
    await expect(cancelMaintenance(db, tech, { id: m.id, reason: "Tarde demais" })).rejects.toMatchObject({ code: "TRANSICAO_INVALIDA" });
  });

  it("com outra manutenção aberta, a impressora continua em manutenção", async () => {
    const first = await openMaintenance(db, tech, { ...input(), changeStatus: true });
    await openMaintenance(db, tech, { ...input(), problem: "Rede instável" });
    await concludeMaintenance(db, tech, { id: first.id, solution: "Ok", changeStatus: true });
    expect(await printerStatus()).toBe("MANUTENCAO");
  });

  it("cancelar exige motivo e o registra", async () => {
    const m = await openMaintenance(db, tech, input());
    await expect(cancelMaintenance(db, tech, { id: m.id, reason: "" })).rejects.toMatchObject({ field: "reason" });
    expect((await cancelMaintenance(db, tech, { id: m.id, reason: "Aberta por engano" })).status).toBe("CANCELADA");
    const [event] = await getPrinterHistory(db, printerId, "manutencoes");
    expect(event).toMatchObject({ reason: "Aberta por engano" });
  });
});

describe("consulta e integridade", () => {
  it("lista as abertas primeiro, com o nome do técnico", async () => {
    const old = await openMaintenance(db, tech, input(), { now: new Date("2026-01-10T12:00:00Z") });
    const closed = await openMaintenance(db, tech, input(), { now: new Date("2026-02-10T12:00:00Z") });
    await concludeMaintenance(db, tech, { id: closed.id, solution: "Ok" });
    const list = await listMaintenances(db, printerId);
    expect(list.map((m) => m.id)).toEqual([old.id, closed.id]);
    expect(list[0].technician.name).toBe("Bruno");
  });

  it("o histórico reconstruído confere; alteração por fora é apontada", async () => {
    expect((await checkPrinterIntegrity(db)).problems).toEqual([]);
    const m = await openMaintenance(db, tech, input());
    await db.maintenance.update({ where: { id: m.id }, data: { status: "CANCELADA", closedAt: new Date() } });
    expect((await checkPrinterIntegrity(db)).problems).toEqual([{ name: `IMP-${count}`, problems: [`manutenção ${m.id}: situação gravada difere do histórico`] }]);
  });
});
