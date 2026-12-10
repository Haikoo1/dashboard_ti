// Notificações: geradas a partir do que está gravado, sem duplicar e encerradas quando o motivo acaba.
// Roda contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { syncNotifications } from "@/modules/notifications/service";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { concludeMaintenance, openMaintenance } from "@/modules/printers/service/maintenance-service";
import { createPrinter } from "@/modules/printers/service/printer-service";
import { registerMovement } from "@/modules/supplies/service/movement-service";
import { configureStock } from "@/modules/supplies/service/stock-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, createTicket, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const NOW = mar(20, 15);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
let ids: { admin: number; tech: number; sector: number; hp: number; model: number; priority: number; category: number };

beforeEach(async () => {
  await resetDatabase(db);
  const sector = (await db.sector.create({ data: { name: "TI" } })).id;
  const person = async (name: string, role: "ADMIN" | "TECNICO") =>
    (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: sector } })).id;
  const admin = await person("ana", "ADMIN");
  const tech = await person("caio", "TECNICO");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const model = (await createPrinterModel(db, admin, { manufacturerId: hp, name: "M404" })).id;
  const priority = (await db.priority.create({ data: { name: "Alta", level: 2, color: "#FF0000", responseSlaMinutes: 60, resolutionSlaMinutes: 240 } })).id;
  const category = (await db.category.create({ data: { name: "Rede" } })).id;
  ids = { admin, tech, sector, hp, model, priority, category };
});

const ticket = (number: string, openedAt: Date, done = false) =>
  createTicket(db, {
    number,
    openedAt,
    priorityId: ids.priority,
    resolutionSlaMinutes: 240,
    categoryId: ids.category,
    requesterId: ids.admin,
    sectorId: ids.sector,
    events: done ? [{ at: new Date(openedAt.getTime() + 60_000), by: ids.tech, status: "CONCLUIDO" }] : [],
  });
const supply = async (code: string) => (await createSupply(db, ids.admin, { manufacturerId: ids.hp, code, color: "PRETO" })).id;
const buy = (supplyId: number, quantity: number) => registerMovement(db, ids.tech, { supplyId, type: "ENTRADA_COMPRA", quantity }, { now: daysAgo(1) });
const printer = async (name: string) => (await createPrinter(db, ids.admin, { name, modelId: ids.model, sectorId: ids.sector }, { now: daysAgo(100) })).id;
const maintenance = (printerId: number, openedAt: Date) =>
  openMaintenance(db, ids.tech, { printerId, type: "CORRETIVA", problem: "Atolando papel", technicianId: ids.tech }, { now: openedAt });

const open = () => db.notification.findMany({ where: { resolvedAt: null }, orderBy: { key: "asc" } });

describe("PR atrasado", () => {
  it("avisa só o PR aberto com prazo vencido", async () => {
    const late = await ticket("PR-2026-0001", daysAgo(3));
    await ticket("PR-2026-0002", NOW); // ainda no prazo
    await ticket("PR-2026-0003", daysAgo(3), true); // já concluído

    await syncNotifications(db, NOW);

    expect(await open()).toMatchObject([
      { kind: "PR_ATRASADO", key: `PR_ATRASADO:${late.id}`, title: "PR-2026-0001 está atrasado", href: "/prs/PR-2026-0001", readAt: null },
    ]);
  });

  it("título novo atualiza o texto sem desmarcar como lido; concluir o PR encerra o aviso", async () => {
    const late = await ticket("PR-2026-0001", daysAgo(3));
    await syncNotifications(db, NOW);
    await db.notification.updateMany({ data: { readAt: NOW } });

    await db.ticket.update({ where: { id: late.id }, data: { title: "Sem internet no RH" } });
    await syncNotifications(db, NOW);
    expect(await open()).toMatchObject([{ detail: expect.stringMatching(/^Sem internet no RH · prazo venceu em /), readAt: NOW }]);

    await db.ticket.update({ where: { id: late.id }, data: { status: "CONCLUIDO", closedAt: NOW } });
    await syncNotifications(db, NOW);
    expect(await open()).toEqual([]);
    expect(await db.notification.count()).toBe(1);
  });
});

describe("toner", () => {
  it("avisa sem estoque e abaixo do mínimo; com estoque e inativo não", async () => {
    const empty = await supply("ZERO");
    const low = await supply("BAIXO");
    const fine = await supply("OK");
    const off = await supply("INATIVO");
    await buy(low, 2);
    await configureStock(db, ids.admin, { supplyId: low, minimum: 5, unit: "unidade", location: "" });
    await buy(fine, 20);
    await updateSupply(db, ids.admin, { id: off, manufacturerId: ids.hp, code: "INATIVO", color: "PRETO", active: false });

    await syncNotifications(db, NOW);

    const found = await open();
    expect(found.map((n) => n.key)).toEqual([`TONER_BAIXO:${low}`, `TONER_SEM_ESTOQUE:${empty}`]);
    expect(found[0]).toMatchObject({ title: "HP BAIXO abaixo do mínimo", detail: "Saldo 2, mínimo 5", href: `/toners/modelos/${low}` });
  });

  it("atualiza o texto quando o saldo muda, sem criar outro aviso nem desmarcar como lido", async () => {
    const low = await supply("BAIXO");
    await buy(low, 4);
    await configureStock(db, ids.admin, { supplyId: low, minimum: 5, unit: "unidade", location: "" });
    await syncNotifications(db, NOW);
    await db.notification.updateMany({ data: { readAt: NOW } });

    await configureStock(db, ids.admin, { supplyId: low, minimum: 8, unit: "unidade", location: "" });
    await syncNotifications(db, NOW);

    expect(await db.notification.findMany()).toMatchObject([{ detail: "Saldo 4, mínimo 8", readAt: NOW }]);
  });

  it("passar de zerado para abaixo do mínimo é um aviso novo, ainda não lido", async () => {
    const toner = await supply("ZERO");
    await configureStock(db, ids.admin, { supplyId: toner, minimum: 5, unit: "unidade", location: "" });
    await syncNotifications(db, NOW);
    await db.notification.updateMany({ data: { readAt: NOW } });

    await buy(toner, 2);
    await syncNotifications(db, NOW);

    expect(await open()).toMatchObject([{ key: `TONER_BAIXO:${toner}`, readAt: null }]);
    expect(await db.notification.count({ where: { key: `TONER_SEM_ESTOQUE:${toner}`, resolvedAt: NOW } })).toBe(1);
  });
});

describe("manutenção parada", () => {
  it("avisa só depois de 7 dias em aberto", async () => {
    const old = await maintenance(await printer("IMP-01"), daysAgo(8));
    await maintenance(await printer("IMP-02"), daysAgo(6));

    await syncNotifications(db, NOW);

    expect(await open()).toMatchObject([
      { kind: "MANUTENCAO_PARADA", key: `MANUTENCAO_PARADA:${old.id}`, title: "Manutenção parada: IMP-01", href: `/impressoras/${old.printerId}` },
    ]);
  });
});

describe("ciclo de vida", () => {
  it("sincronizar de novo, inclusive ao mesmo tempo, não duplica", async () => {
    await supply("ZERO");
    await ticket("PR-2026-0001", daysAgo(3));

    await Promise.all([syncNotifications(db, NOW), syncNotifications(db, NOW), syncNotifications(db, NOW)]);
    await syncNotifications(db, NOW);

    expect(await db.notification.count()).toBe(2);
  });

  it("encerra quando o motivo acaba, guarda no histórico e avisa de novo se voltar", async () => {
    const toner = await supply("ZERO");
    const stalled = await maintenance(await printer("IMP-01"), daysAgo(10));
    await syncNotifications(db, NOW);

    await buy(toner, 3);
    await concludeMaintenance(db, ids.tech, { id: stalled.id, solution: "Rolete trocado" }, { now: NOW });
    await syncNotifications(db, NOW);
    expect(await open()).toEqual([]);
    expect(await db.notification.count({ where: { resolvedAt: NOW } })).toBe(2);

    await registerMovement(db, ids.tech, { supplyId: toner, type: "DESCARTE", quantity: 3, discardReason: "DANIFICADO", reason: "caixa amassada" }, { now: NOW });
    await syncNotifications(db, NOW);
    expect(await open()).toMatchObject([{ key: `TONER_SEM_ESTOQUE:${toner}`, readAt: null }]);
    expect(await db.notification.count()).toBe(3);
  });

  it("sem nenhum motivo, não cria nada", async () => {
    await syncNotifications(db, NOW);
    expect(await db.notification.count()).toBe(0);
  });
});
