// Vínculo entre instalações e PRs contra o banco de TESTES. Nada é gravado no PR.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { createPrinter } from "@/modules/printers/service/printer-service";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { getInstallationChoices, getTicketSupplies } from "@/modules/supplies/queries/installations";
import { addTonerCompatibility } from "@/modules/supplies/service/compatibility-service";
import { installSupply, voidInstallation } from "@/modules/supplies/service/installation-service";
import { registerMovement } from "@/modules/supplies/service/movement-service";
import { createSupply } from "@/modules/supplies/service/supply-service";
import { checkIntegrity } from "@/modules/tickets/queries/integrity";
import { cancelTicket, createTicket, editTicket } from "@/modules/tickets/service/ticket-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const T0 = mar(10, 9);
const NOW = mar(10, 11);
let ids: { admin: number; tech: number; category: number; priority: number; a: number; b: number; supply: number; spare: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = (await db.sector.create({ data: { name: "TI" } })).id;
  const person = async (name: string, role: "ADMIN" | "TECNICO") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: ti } })).id;
  const admin = await person("ana", "ADMIN");
  const tech = await person("caio", "TECNICO");
  const priority = (await db.priority.create({ data: { name: "Alta", level: 2, color: "#888888", responseSlaMinutes: 120, resolutionSlaMinutes: 480 } })).id;
  const category = (await db.category.create({ data: { name: "Impressoras" } })).id;
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const model = (await createPrinterModel(db, admin, { manufacturerId: hp, name: "M404" })).id;
  const printer = async (name: string) => (await createPrinter(db, admin, { name, modelId: model, sectorId: ti }, { now: mar(1, 12) })).id;
  const a = await printer("IMP-A");
  const b = await printer("IMP-B");
  const toner = async (code: string) => {
    const id = (await createSupply(db, admin, { manufacturerId: hp, code, color: "PRETO" })).id;
    await addTonerCompatibility(db, admin, { printerModelId: model, tonerModelId: id });
    await registerMovement(db, tech, { supplyId: id, type: "ENTRADA_COMPRA", quantity: 5 }, { now: mar(1, 13) });
    return id;
  };
  ids = { admin, tech, category, priority, a, b, supply: await toner("A1"), spare: await toner("A1X") };
});

const open = async (printerId?: number) =>
  createTicket(db, ids.tech, { title: "Toner acabou", description: "Impressora pede troca de toner.", requesterName: "Tecnico", sectorId: (await db.sector.findFirstOrThrow()).id, categoryId: ids.category, priorityId: ids.priority, printerId }, { now: T0 });

type Input = Parameters<typeof installSupply>[2];
const install = (ticket: string | undefined, extra: Partial<Input> = {}) => installSupply(db, ids.tech, { printerId: ids.a, supplyId: ids.supply, quantity: 1, ticket, ...extra }, { now: NOW });
const failsWith = (promise: Promise<unknown>) => expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.field === "ticket");
const snapshot = async (id: number) => ({ ticket: await db.ticket.findUniqueOrThrow({ where: { id } }), events: await db.ticketEvent.count(), comments: await db.ticketComment.count() });

describe("instalação vinculada a PR", () => {
  it("liga instalação e saída ao PR sem alterar o PR nem a linha do tempo", async () => {
    const t = await open(ids.a);
    const before = await snapshot(t.id);
    const done = await install(t.number.toLowerCase());
    expect(done.ticketId).toBe(t.id);
    expect(await db.stockMovement.findFirstOrThrow({ where: { installationId: done.id } })).toMatchObject({ ticketId: t.id });
    expect(await snapshot(t.id)).toEqual(before);
    expect((await checkIntegrity(db, mar(10, 12))).ticketProblems).toEqual([]);
  });

  it("PR sem impressora pode ser vinculado", async () => {
    const t = await open();
    expect((await install(t.number)).ticketId).toBe(t.id);
  });

  it("recusa PR de outra impressora, encerrado, inexistente ou mal escrito", async () => {
    const other = await open(ids.b);
    const closed = await open(ids.a);
    await cancelTicket(db, ids.admin, { ticketId: closed.id, reason: "duplicado" }, { now: mar(10, 10) });
    for (const ticket of [other.number, closed.number, "PR-2026-9999", "abc"]) await failsWith(install(ticket));
    expect(await db.supplyInstallation.count()).toBe(0);
  });

  it("na troca, a devolução fica com o PR da instalação retirada; anulação mantém o vínculo", async () => {
    const first = await open(ids.a);
    const second = await open(ids.a);
    const old = await install(first.number);
    const swap = await install(second.number, { supplyId: ids.spare, replacedId: old.id, removalReason: "INCOMPATIVEL", removalDestination: "DEVOLVIDO_ESTOQUE", removalNotes: "lacrado" });
    expect(await db.stockMovement.findFirstOrThrow({ where: { type: "DEVOLUCAO_ESTOQUE" } })).toMatchObject({ ticketId: first.id });
    await voidInstallation(db, ids.admin, { installationId: swap.id, reason: "errada" }, { now: NOW });
    const reversals = await db.stockMovement.findMany({ where: { type: "ESTORNO" }, orderBy: { id: "asc" } });
    expect(reversals.map((m) => m.ticketId)).toEqual([second.id, first.id]);
  });

  it("instalação e mudança de impressora do mesmo PR ao mesmo tempo terminam sem travar", async () => {
    const t = await open(ids.a);
    const results = await Promise.allSettled([install(t.number), editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.b }, { now: NOW })]);
    expect(results[1].status).toBe("fulfilled");
    if (results[0].status === "rejected") expect(results[0].reason).toBeInstanceOf(SupplyError);
  });
});

describe("consultas do PR", () => {
  it("devolve o PR com as instalações dele e as opções de PR por impressora", async () => {
    const t = await open(ids.a);
    const closed = await open(ids.a);
    await cancelTicket(db, ids.admin, { ticketId: closed.id, reason: "x" }, { now: mar(10, 10) });
    const done = await install(t.number);
    await install(undefined, { supplyId: ids.spare });
    const found = (await getTicketSupplies(db, t.number))!;
    expect(found.supplyInstallations.map((i) => i.id)).toEqual([done.id]);
    expect(found.status).toBe("ABERTO");
    const choices = await getInstallationChoices(db);
    expect(choices.printers.find((p) => p.id === ids.a)!.tickets.map((x) => x.number)).toEqual([t.number]);
  });
});
