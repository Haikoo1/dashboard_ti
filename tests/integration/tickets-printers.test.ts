// Vínculo entre PRs e impressoras contra o banco de TESTES.
// Toda gravação em PR passa pelo ticket-service.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { getPrinterTickets, getTicketPrinterOptions } from "@/modules/printers/queries/tickets";
import { parseListFilters } from "@/modules/tickets/domain/list-filters";
import { getTicketDetail } from "@/modules/tickets/queries/detail";
import { checkIntegrity } from "@/modules/tickets/queries/integrity";
import { listTickets } from "@/modules/tickets/queries/list";
import { createTicket, editTicket } from "@/modules/tickets/service/ticket-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const T0 = mar(10, 9);
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);

let ids: { admin: number; tech: number; requester: number; category: number; priority: number; a: number; b: number; inactive: number; fin: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const fin = await db.sector.create({ data: { name: "Financeiro" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE", sectorId: number) =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId } })).id;
  const admin = await user("Admin", "ADMIN", ti.id);
  const tech = await user("Tecnico", "TECNICO", ti.id);
  const requester = await user("Ana", "SOLICITANTE", fin.id);
  const priority = await db.priority.create({ data: { name: "Alta", level: 2, color: "#888888", responseSlaMinutes: 120, resolutionSlaMinutes: 480 } });
  const category = await db.category.create({ data: { name: "Impressoras" } });
  const hp = await createManufacturer(db, admin, { name: "HP" });
  const model = await createPrinterModel(db, admin, { manufacturerId: hp.id, name: "M404" });
  const printer = async (name: string, sectorId: number) => (await createPrinter(db, admin, { name, modelId: model.id, sectorId, location: "2º andar" })).id;
  const a = await printer("IMP-A", ti.id);
  const b = await printer("IMP-B", fin.id);
  const inactive = await printer("IMP-C", fin.id);
  await changePrinterStatus(db, admin, { id: inactive, to: "INATIVA", reason: "Baixa" });
  ids = { admin, tech, requester, category: category.id, priority: priority.id, a, b, inactive, fin: fin.id };
});

const open = (printerId?: number | null, actor = ids.tech) =>
  createTicket(
    db,
    actor,
    { title: "Impressora falhando", description: "Páginas saem em branco desde cedo.", requesterName: "Ana", sectorId: ids.fin, categoryId: ids.category, priorityId: ids.priority, printerId },
    { now: T0 },
  );

const intact = async () => expect((await checkIntegrity(db, at(10))).ticketProblems).toEqual([]);

describe("abertura com impressora", () => {
  it("grava o vínculo e o registra no evento de abertura", async () => {
    const t = await open(ids.b);
    expect(t.printerId).toBe(ids.b);
    const event = await db.ticketEvent.findFirstOrThrow({ where: { ticketId: t.id, type: "CRIADO" } });
    expect(event.changes).toEqual({ impressora: { de: null, para: { id: ids.b, nome: "IMP-B" } } });
    await intact();
  });

  it("é opcional; impressora inativa ou inexistente é recusada sem criar o PR", async () => {
    expect((await open()).printerId).toBeNull();
    await expect(open(ids.inactive)).rejects.toMatchObject({ field: "printerId" });
    await expect(open(999_999)).rejects.toMatchObject({ field: "printerId" });
    expect(await db.ticket.count()).toBe(1);
  });
});

describe("edição do vínculo", () => {
  it("vincular, trocar e remover ficam no histórico com o antes e o depois", async () => {
    const t = await open();
    await editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.a }, { now: at(1) });
    await editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.b }, { now: at(2) });
    await editTicket(db, ids.tech, { ticketId: t.id, printerId: null }, { now: at(3) });
    const last = await db.ticketEvent.findMany({ where: { ticketId: t.id, type: "DADOS_ALTERADOS" }, orderBy: { id: "asc" } });
    expect(last.map((e) => e.changes)).toEqual([
      { impressora: { de: null, para: { id: ids.a, nome: "IMP-A" } } },
      { impressora: { de: { id: ids.a, nome: "IMP-A" }, para: { id: ids.b, nome: "IMP-B" } } },
      { impressora: { de: { id: ids.b, nome: "IMP-B" }, para: null } },
    ]);
    await intact();
  });

  it("sem mudança, impressora inativa, solicitante e PR encerrado são recusados", async () => {
    const t = await open(ids.a);
    await expect(editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.a })).rejects.toMatchObject({ code: "SEM_ALTERACAO" });
    await expect(editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.inactive })).rejects.toMatchObject({ field: "printerId" });
    await expect(editTicket(db, ids.requester, { ticketId: t.id, printerId: ids.b })).rejects.toMatchObject({ code: "SEM_PERMISSAO" });
    await db.ticket.update({ where: { id: t.id }, data: { status: "CANCELADO", closedAt: at(1) } });
    await expect(editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.b })).rejects.toMatchObject({ code: "PR_ENCERRADO" });
  });

  it("omitir o campo mantém o vínculo, mesmo que a impressora tenha sido inativada depois", async () => {
    const t = await open(ids.a);
    await changePrinterStatus(db, ids.admin, { id: ids.a, to: "INATIVA", reason: "Baixa" });
    await editTicket(db, ids.tech, { ticketId: t.id, title: "Impressora parada", printerId: ids.a }, { now: at(1) });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).printerId).toBe(ids.a);
  });

  it("edição feita pela equipe em PR sem resposta não quebra a conferência do histórico", async () => {
    const t = await open();
    await editTicket(db, ids.tech, { ticketId: t.id, title: "Impressora do financeiro" }, { now: at(1) });
    await intact();
  });

  it("vínculo gravado por fora do service é apontado", async () => {
    const t = await open();
    await db.ticket.update({ where: { id: t.id }, data: { printerId: ids.a } });
    const [problem] = (await checkIntegrity(db, at(1))).ticketProblems;
    expect(problem.problems).toEqual([`impressora: histórico dá null, gravado ${ids.a}`]);
  });
});

describe("consultas", () => {
  it("detalhe, linha do tempo, filtro da listagem e chamados da impressora", async () => {
    const t = await open(ids.a);
    await open();
    await editTicket(db, ids.tech, { ticketId: t.id, printerId: ids.b }, { now: at(1) });

    const detail = (await getTicketDetail(db, t.number, at(2), { role: "TECNICO" }))!;
    expect(detail.printer).toMatchObject({ id: ids.b, name: "IMP-B", location: "2º andar", sector: { name: "Financeiro" } });
    const changes = detail.timeline.map((e) => e.changes);
    expect(JSON.stringify(changes)).toContain('"label":"Impressora","from":"IMP-A","to":"IMP-B"');

    const { filters } = parseListFilters({ impressora: String(ids.b) });
    expect((await listTickets(db, filters, at(2))).items.map((r) => r.number)).toEqual([t.number]);

    expect((await getPrinterTickets(db, ids.b)).map((r) => r.number)).toEqual([t.number]);
    expect(await getPrinterTickets(db, ids.a)).toEqual([]);
  });

  it("opções para o PR: sem inativas, sem dados de rede; a atual aparece mesmo inativa", async () => {
    const options = await getTicketPrinterOptions(db);
    expect(options.map((o) => o.name)).toEqual(["IMP-A", "IMP-B"]);
    expect(Object.keys(options[0]).sort()).toEqual(["id", "location", "name", "room", "sectorId", "sectorName"]);
    expect((await getTicketPrinterOptions(db, ids.inactive)).map((o) => o.name)).toContain("IMP-C");
  });
});
