// Quem pede o PR é um nome digitado com o setor; quem registra e atende é o dono.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getOverdueAlerts } from "@/modules/dashboard/queries/alerts";
import { listHistory } from "@/modules/history/queries/list";
import { parseHistoryFilters } from "@/modules/history/domain/filters";
import { checkIntegrity } from "@/modules/tickets/queries/integrity";
import { listRequesters, listTickets } from "@/modules/tickets/queries/list";
import { parseListFilters } from "@/modules/tickets/domain/list-filters";
import { addComment, changeTicketStatus, concludeTicket, createTicket } from "@/modules/tickets/service/ticket-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { owner: number; fin: number; rh: number; off: number; category: number; priority: number };

beforeEach(async () => {
  await resetDatabase(db);
  const owner = await db.user.create({ data: { name: "Dono", email: "dono@teste.local", role: "ADMIN" } });
  const [fin, rh, off] = [
    await db.sector.create({ data: { name: "Financeiro" } }),
    await db.sector.create({ data: { name: "RH" } }),
    await db.sector.create({ data: { name: "Antigo", active: false } }),
  ];
  const category = await db.category.create({ data: { name: "Hardware" } });
  const priority = await db.priority.create({
    data: { name: "Alta", level: 1, color: "#f97316", responseSlaMinutes: 60, resolutionSlaMinutes: 120 },
  });
  ids = { owner: owner.id, fin: fin.id, rh: rh.id, off: off.id, category: category.id, priority: priority.id };
});

const open = (over: Record<string, unknown> = {}, now = mar(10, 9)) =>
  createTicket(
    db,
    ids.owner,
    {
      title: "Impressora não imprime",
      description: "Parou de imprimir desde cedo.",
      requesterName: "  Maria  das Dores ",
      sectorId: ids.fin,
      categoryId: ids.category,
      priorityId: ids.priority,
      ...over,
    },
    { now },
  );

describe("solicitante digitado", () => {
  it("guarda o nome e o setor escolhido, sem usuário e sem responsável", async () => {
    const t = await open();
    expect(t).toMatchObject({
      requesterName: "Maria das Dores",
      requesterId: null,
      sectorId: ids.fin,
      assigneeId: null,
      firstResponseAt: null,
    });
  });

  it("exige nome e setor ativo", async () => {
    await expect(open({ requesterName: "  " })).rejects.toMatchObject({ code: "DADOS_INVALIDOS", field: "requesterName" });
    await expect(open({ sectorId: ids.off })).rejects.toMatchObject({ code: "DADOS_INVALIDOS", field: "sectorId" });
    await expect(open({ sectorId: 999 })).rejects.toMatchObject({ code: "DADOS_INVALIDOS", field: "sectorId" });
  });

  it("concluir sem ter iniciado assume o PR para o dono e conta como primeira resposta", async () => {
    const t = await open();
    const done = await concludeTicket(db, ids.owner, { ticketId: t.id, solution: "Trocado o cabo" }, { now: mar(10, 10) });
    expect(done).toMatchObject({ status: "CONCLUIDO", assigneeId: ids.owner, firstResponseAt: mar(10, 10) });
    expect((await checkIntegrity(db, mar(10, 11))).ticketProblems).toEqual([]);
  });

  it("marcar como pendente sem ter iniciado também assume o PR para o dono", async () => {
    const t = await open();
    const pending = await changeTicketStatus(db, ids.owner, { ticketId: t.id, to: "PENDENTE", detail: "Aguardando peça" }, { now: mar(10, 10) });
    expect(pending).toMatchObject({ status: "PENDENTE", assigneeId: ids.owner });
    expect((await checkIntegrity(db, mar(10, 11))).ticketProblems).toEqual([]);
  });

  it("o comentário do dono é a primeira resposta", async () => {
    const t = await open();
    await addComment(db, ids.owner, { ticketId: t.id, body: "Estou indo ver." }, { now: mar(10, 10) });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).firstResponseAt).toEqual(mar(10, 10));
  });

  it("aparece na listagem, no Histórico e nos alertas, e é achado pelo nome", async () => {
    await open();
    const listed = await listTickets(db, parseListFilters({ busca: "das dores" }).filters, mar(20, 9));
    expect(listed.items.map((i) => i.requesterName)).toEqual(["Maria das Dores"]);
    const history = await listHistory(db, parseHistoryFilters({ busca: "das dores", campo: "solicitante" }).filters);
    expect(history.items.map((i) => i.requesterName)).toEqual(["Maria das Dores"]);
    const alerts = await getOverdueAlerts(db, mar(20, 9));
    expect(alerts.items.map((i) => i.requesterName)).toEqual(["Maria das Dores"]);
  });

  it("sugere os nomes já usados, cada um com o último setor", async () => {
    await open({ requesterName: "Maria", sectorId: ids.fin }, mar(10, 9));
    await open({ requesterName: "João", sectorId: ids.fin }, mar(10, 10));
    await open({ requesterName: "Maria", sectorId: ids.rh }, mar(11, 9));
    expect(await listRequesters(db)).toEqual([
      { name: "João", sectorId: ids.fin },
      { name: "Maria", sectorId: ids.rh },
    ]);
  });
});
