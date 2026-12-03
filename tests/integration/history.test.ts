// Testes do módulo Histórico contra o banco de TESTES (gestao_ti_test).
// Os PRs são criados pelo service real, como acontece no sistema.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { HISTORY_DEFAULT_DIRECTION, parseHistoryFilters, type HistoryFilters } from "@/modules/history/domain/filters";
import { getTicketHistory } from "@/modules/history/queries/detail";
import ExcelJS from "exceljs";
import { buildReport, renderReport } from "@/modules/history/export";
import { listHistory } from "@/modules/history/queries/list";
import { getHistoryStats } from "@/modules/history/queries/stats";
import { parseStatsFilters, resolveStatsPeriod } from "@/modules/history/domain/stats-period";
import { comparePeriods } from "@/modules/history/domain/stats-compare";
import { getIndicatorCards } from "@/modules/dashboard/queries/indicators";
import { resolvePeriod } from "@/modules/dashboard/domain/period";
import { getRecurrenceReport } from "@/modules/history/queries/recurrence";
import { parseRecurrenceFilters } from "@/modules/history/domain/recurrence-filters";
import { searchSolutions } from "@/modules/history/queries/solutions";
import {
  assignTicket,
  cancelTicket,
  changeTicketPriority,
  changeTicketStatus,
  concludeTicket,
  createTicket,
  reopenTicket,
} from "@/modules/tickets/service/ticket-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db: PrismaClient = createTestDb();
afterAll(() => db.$disconnect());

const H = 60 * 60_000;
const T0 = mar(10, 9); // 10/03/2026 09:00 em Brasília
const at = (hours: number) => new Date(T0.getTime() + hours * H);

const ids = {} as Record<"tech" | "tech2" | "ana" | "joao" | "fin" | "rh" | "alta" | "baixa" | "hardware" | "impressoras", number>;
const t = {} as Record<"impressora" | "computador" | "senha" | "teclado" | "aberto" | "acao", { id: number; number: string }>;

/**
 * Cenário (criado uma vez; os testes só leem):
 * - impressora: aberto 10/03 (Ana/Financeiro), concluído em 2h, reaberto, concluído de novo em 30h
 * - computador: aberto 11/03, transferido Tecnico Um → Tecnico Dois, concluído em 5h
 * - senha: aberto 12/03 (João/RH), cancelado em 12/03
 * - teclado: aberto 12/03, atribuído e depois responsável removido (pendente) → "último responsável"
 * - aberto: aberto 13/03, nunca atribuído
 * - acao: "Configuração de ação" (acentos), concluído em 1h
 */
beforeAll(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const fin = await db.sector.create({ data: { name: "Financeiro" } });
  const rh = await db.sector.create({ data: { name: "Recursos Humanos" } });
  const user = (name: string, role: "TECNICO" | "SOLICITANTE", sectorId: number) =>
    db.user.create({ data: { name, email: `${name.toLowerCase().replace(/\s/g, ".")}@teste.local`, role, sectorId } });
  const [tech, tech2, ana, joao] = [
    await user("Tecnico Um", "TECNICO", ti.id),
    await user("Tecnico Dois", "TECNICO", ti.id),
    await user("Ana Souza", "SOLICITANTE", fin.id),
    await user("João Lima", "SOLICITANTE", rh.id),
  ];
  const alta = await db.priority.create({ data: { name: "Alta", level: 2, color: "#f97316", responseSlaMinutes: 120, resolutionSlaMinutes: 480 } });
  const baixa = await db.priority.create({ data: { name: "Baixa", level: 4, color: "#6b7280", responseSlaMinutes: 480, resolutionSlaMinutes: 4320 } });
  const hardware = await db.category.create({ data: { name: "Hardware" } });
  const impressoras = await db.category.create({ data: { name: "Impressoras" } });
  Object.assign(ids, { tech: tech.id, tech2: tech2.id, ana: ana.id, joao: joao.id, fin: fin.id, rh: rh.id, alta: alta.id, baixa: baixa.id, hardware: hardware.id, impressoras: impressoras.id });

  const open = (title: string, requesterId: number, categoryId: number, priorityId: number, now: Date) =>
    createTicket(db, requesterId, { title, description: "Descrição do problema relatado.", requesterId, categoryId, priorityId }, { now });
  const start = (id: number, by: number, now: Date) => changeTicketStatus(db, by, { ticketId: id, to: "EM_ANDAMENTO" }, { now });

  t.impressora = await open("Impressora não imprime", ana.id, impressoras.id, alta.id, at(0));
  await start(t.impressora.id, tech.id, at(1));
  await concludeTicket(db, tech.id, { ticketId: t.impressora.id, solution: "Spooler reiniciado" }, { now: at(2) });
  await reopenTicket(db, tech.id, { ticketId: t.impressora.id, reason: "Voltou a falhar" }, { now: at(20) });
  await concludeTicket(db, tech.id, { ticketId: t.impressora.id, solution: "Driver reinstalado" }, { now: at(30) });

  t.computador = await open("Computador não liga", ana.id, hardware.id, baixa.id, at(24));
  await start(t.computador.id, tech.id, at(25));
  await assignTicket(db, tech.id, { ticketId: t.computador.id, assigneeId: tech2.id, reason: "Especialista" }, { now: at(26) });
  await concludeTicket(db, tech2.id, { ticketId: t.computador.id, solution: "Fonte trocada" }, { now: at(29) });

  t.senha = await open("Redefinição de senha", joao.id, hardware.id, alta.id, at(48));
  await cancelTicket(db, tech.id, { ticketId: t.senha.id, reason: "Duplicado" }, { now: at(49) });

  t.teclado = await open("Teclado falhando", joao.id, hardware.id, baixa.id, at(50));
  await assignTicket(db, tech2.id, { ticketId: t.teclado.id, assigneeId: tech2.id }, { now: at(51) });
  await changeTicketStatus(db, tech2.id, { ticketId: t.teclado.id, to: "PENDENTE", detail: "Aguardando peça" }, { now: at(52) });
  await assignTicket(db, tech2.id, { ticketId: t.teclado.id, assigneeId: null }, { now: at(53) });

  t.aberto = await open("Monitor piscando", ana.id, hardware.id, baixa.id, at(72));

  t.acao = await open("Configuração de ação no ERP", joao.id, hardware.id, alta.id, at(73));
  await start(t.acao.id, tech.id, at(73.5));
  await concludeTicket(db, tech.id, { ticketId: t.acao.id, solution: "Feito" }, { now: at(74) });
});

/** Filtros como a tela monta: cada ordenação com a sua direção padrão, salvo indicação. */
const filters = (f: Partial<HistoryFilters> = {}): HistoryFilters => {
  const base = parseHistoryFilters({}).filters;
  const sort = f.sort ?? base.sort;
  return { ...base, direction: HISTORY_DEFAULT_DIRECTION[sort], ...f };
};
const numbers = async (f: Partial<HistoryFilters>) => (await listHistory(db, filters(f))).items.map((i) => i.number);

describe("listagem histórica", () => {
  it("mostra todos os PRs (inclusive em andamento), com resumo e as colunas do histórico", async () => {
    const r = await listHistory(db, filters());
    expect(r.summary).toEqual({ total: 6, concluded: 3, cancelled: 1, reopened: 1, avgResolutionMinutes: Math.round(((30 + 5 + 1) * 60) / 3) });
    const byNumber = new Map(r.items.map((i) => [i.number, i]));
    // Reaberto: tempo até a última conclusão (30h).
    expect(byNumber.get(t.impressora.number)).toMatchObject({ reopened: true, resolutionMinutes: 30 * 60, closedAt: at(30), assignments: 1 });
    expect(byNumber.get(t.computador.number)).toMatchObject({ assignments: 2, assignee: { name: "Tecnico Dois", current: true }, resolutionMinutes: 5 * 60 });
    // Cancelado: encerrado, sem tempo de resolução.
    expect(byNumber.get(t.senha.number)).toMatchObject({ status: "CANCELADO", closedAt: at(49), resolutionMinutes: null });
    // Responsável removido: mostra o último registrado no histórico.
    expect(byNumber.get(t.teclado.number)).toMatchObject({ status: "PENDENTE", assignee: { name: "Tecnico Dois", current: false } });
    expect(byNumber.get(t.aberto.number)).toMatchObject({ assignee: null, closedAt: null, resolutionMinutes: null });
  });

  it("pesquisa por número, título (sem acentos) e solicitante", async () => {
    expect(await numbers({ q: t.senha.number, field: "numero" })).toEqual([t.senha.number]);
    expect(await numbers({ q: "impressora NAO", field: "titulo" })).toEqual([t.impressora.number]);
    expect(await numbers({ q: "configuracao acao" })).toEqual([t.acao.number]);
    expect((await numbers({ q: "joão", field: "solicitante" })).sort()).toEqual([t.senha.number, t.teclado.number, t.acao.number].sort());
    // Campo restrito: o nome do solicitante não é procurado no título.
    expect(await numbers({ q: "joao", field: "titulo" })).toEqual([]);
    // Curingas são tratados como texto.
    expect(await numbers({ q: "%" })).toEqual([]);
  });

  it("filtros combinados, filtros rápidos e responsável atual ou último", async () => {
    expect((await numbers({ status: "encerrados" })).sort()).toEqual([t.impressora.number, t.computador.number, t.senha.number, t.acao.number].sort());
    expect(await numbers({ reopened: true })).toEqual([t.impressora.number]);
    expect(await numbers({ multipleAssignees: true })).toEqual([t.computador.number]);
    expect(await numbers({ assigneeId: ids.tech2, status: "PENDENTE" })).toEqual([t.teclado.number]);
    expect((await numbers({ sectorId: ids.rh, categoryId: ids.hardware, priorityId: ids.alta })).sort()).toEqual([t.senha.number, t.acao.number].sort());
    expect(await numbers({ status: "encerrados", sectorId: ids.fin, q: "computador" })).toEqual([t.computador.number]);
  });

  it("períodos de abertura e de encerramento em dias inteiros (Brasília)", async () => {
    expect(await numbers({ openedFrom: "2026-03-12", openedTo: "2026-03-12", sort: "numero", direction: "asc" })).toEqual([t.senha.number, t.teclado.number]);
    // Encerrado em 11/03: computador (concluído 11/03 14h) — a impressora foi reaberta e reencerrada em 11/03 15h.
    expect((await numbers({ closedFrom: "2026-03-11", closedTo: "2026-03-11" })).sort()).toEqual([t.impressora.number, t.computador.number].sort());
    expect(await numbers({ closedFrom: "2026-03-12" })).toEqual([t.senha.number, t.acao.number].sort((a, b) => (a < b ? 1 : -1)));
  });

  it("ordenação por data, número, prioridade e tempo de resolução", async () => {
    expect(await numbers({})).toEqual([t.acao, t.aberto, t.teclado, t.senha, t.computador, t.impressora].map((x) => x.number));
    expect(await numbers({ sort: "numero", direction: "asc" })).toEqual([t.impressora, t.computador, t.senha, t.teclado, t.aberto, t.acao].map((x) => x.number));
    const byPriority = (await listHistory(db, filters({ sort: "prioridade" }))).items.map((i) => i.priority.name);
    expect(byPriority).toEqual(["Alta", "Alta", "Alta", "Baixa", "Baixa", "Baixa"]);
    // Maiores resoluções primeiro; sem resolução por último.
    expect((await numbers({ sort: "resolucao" })).slice(0, 3)).toEqual([t.impressora.number, t.computador.number, t.acao.number]);
    expect((await numbers({ sort: "resolucao", direction: "asc" })).slice(0, 3)).toEqual([t.acao.number, t.computador.number, t.impressora.number]);
    expect((await numbers({ sort: "encerramento" })).slice(0, 4)).toEqual([t.acao.number, t.senha.number, t.impressora.number, t.computador.number]);
  });

  it("paginação: 20 por página; página além do fim volta para a última", async () => {
    for (let i = 0; i < 20; i++) {
      await createTicket(db, ids.ana, { title: `Extra ${i}`, description: "Descrição do problema.", requesterId: ids.ana, categoryId: ids.hardware, priorityId: ids.baixa }, { now: at(100 + i) });
    }
    const p1 = await listHistory(db, filters());
    expect(p1).toMatchObject({ page: 1, pageCount: 2, pageSize: 20, summary: { total: 26 } });
    expect(p1.items).toHaveLength(20);
    const p9 = await listHistory(db, filters({ page: 9 }));
    expect(p9.page).toBe(2);
    expect(p9.items).toHaveLength(6);
    expect(new Set([...p1.items, ...p9.items].map((i) => i.id)).size).toBe(26);
  });
});

describe("detalhe histórico", () => {
  it("trajetória do PR transferido: responsáveis, motivo e resultado", async () => {
    const h = (await getTicketHistory(db, t.computador.number, at(200), { role: "TECNICO" }))!;
    expect(h.assignments.entries.map((e) => [e.kind, e.from, e.to, e.reason])).toEqual([
      ["inicial", null, "Tecnico Um", null],
      ["transferencia", "Tecnico Um", "Tecnico Dois", "Especialista"],
    ]);
    expect(h.assignments.stints.map((s) => [s.name, s.minutes])).toEqual([
      ["Tecnico Um", 60],
      ["Tecnico Dois", 180],
    ]);
    expect(h.outcome.closure).toMatchObject({ kind: "conclusao", text: "Fonte trocada", actorName: "Tecnico Dois", at: at(29) });
    expect(h.resolutionMinutes).toBe(5 * 60);
    // A linha do tempo vem dos eventos, em ordem cronológica.
    const times = h.detail.timeline.map((e) => e.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(h.detail.timeline.map((e) => e.kind)).toEqual(["aberto", "atribuido", "status", "atribuido", "concluido"]);
  });

  it("reaberto: duas conclusões, reabertura com justificativa; responsável removido continua no histórico", async () => {
    const imp = (await getTicketHistory(db, t.impressora.number, at(200), { role: "TECNICO" }))!;
    expect(imp.outcome.entries.map((e) => [e.kind, e.text])).toEqual([
      ["conclusao", "Spooler reiniciado"],
      ["reabertura", "Voltou a falhar"],
      ["conclusao", "Driver reinstalado"],
    ]);
    expect(imp.resolutionMinutes).toBe(30 * 60);

    const tec = (await getTicketHistory(db, t.teclado.number, at(60), { role: "TECNICO" }))!;
    expect(tec.assignments).toMatchObject({ initial: "Tecnico Dois", last: "Tecnico Dois", transfers: 0 });
    expect(tec.assignments.entries.map((e) => e.kind)).toEqual(["inicial", "remocao"]);
    expect(tec.outcome).toMatchObject({ pendingMinutes: 8 * 60, closure: null }); // pendente desde 52h, consulta em 60h
  });

  it("prioridade alterada com motivo: original, prazos gravados e direção", async () => {
    await changeTicketPriority(db, ids.tech, { ticketId: t.aberto.id, priorityId: ids.alta, reason: "Diretoria aguardando" }, { now: at(80) });
    const h = (await getTicketHistory(db, t.aberto.number, at(81), { role: "ADMIN" }))!;
    const event = await db.ticketEvent.findFirstOrThrow({ where: { ticketId: t.aberto.id, type: "PRIORIDADE_ALTERADA" } });
    expect(h.priorities.original.name).toBe("Baixa");
    expect(h.priorities.originalDueAt).toEqual(new Date(at(72).getTime() + 4320 * 60_000));
    expect(h.priorities.changes).toEqual([
      expect.objectContaining({ direction: "mais_urgente", reason: "Diretoria aguardando", fromDueAt: event.fromDueAt, toDueAt: event.toDueAt }),
    ]);
  });

  it("comentários internos só para a equipe de TI; PR inexistente devolve nada", async () => {
    const c = await db.ticketComment.create({ data: { ticketId: t.acao.id, authorId: ids.tech, body: "Nota interna", visibility: "INTERNO", createdAt: at(74.5) } });
    await db.ticketEvent.create({ data: { ticketId: t.acao.id, actorId: ids.tech, type: "COMENTARIO", commentId: c.id, createdAt: at(74.5) } });
    const staff = (await getTicketHistory(db, t.acao.number, at(80), { role: "TECNICO" }))!;
    const requester = (await getTicketHistory(db, t.acao.number, at(80), { role: "SOLICITANTE" }))!;
    expect(staff.detail.comments.map((x) => x.body)).toEqual(["Nota interna"]);
    expect(requester.detail.comments).toEqual([]);
    expect(requester.detail.timeline.some((e) => e.kind === "comentario")).toBe(false);
    expect(await getTicketHistory(db, "PR-2026-9999", at(80), { role: "TECNICO" })).toBeNull();
  });
});

describe("pesquisa de soluções", () => {
  const search = (f: Partial<Parameters<typeof searchSolutions>[1]> = {}) => searchSolutions(db, { page: 1, ...f });

  it("só PRs concluídos; considera todas as soluções (inclusive a que não resolveu)", async () => {
    const all = await search();
    // impressora, computador e acao estão concluídos; cancelado e em atendimento não entram.
    expect(all.items.map((i) => i.number).sort()).toEqual([t.impressora.number, t.computador.number, t.acao.number].sort());
    expect(all.terms).toEqual([]);

    const spooler = await search({ q: "spooler" });
    expect(spooler.items).toHaveLength(1);
    expect(spooler.items[0]).toMatchObject({
      number: t.impressora.number,
      final: { solution: "Driver reinstalado" },
      previous: [expect.objectContaining({ solution: "Spooler reiniciado" })],
      resolutionMinutes: 30 * 60,
    });
  });

  it("pesquisa em título, descrição, categoria e número, sem acentos; relevância ordena", async () => {
    expect((await search({ q: "IMPRESSORA nao" })).items.map((i) => i.number)).toEqual([t.impressora.number]);
    expect((await search({ q: t.computador.number })).items.map((i) => i.number)).toEqual([t.computador.number]);
    // "hardware" é a categoria de computador e acao.
    expect((await search({ q: "hardware" })).items.map((i) => i.number).sort()).toEqual([t.computador.number, t.acao.number].sort());
    // "descricao" aparece na descrição de todos; "fonte" só na solução do computador.
    const ranked = await search({ q: "fonte problema" });
    expect(ranked.items.map((i) => i.number)).toEqual([t.computador.number]);
    expect(ranked.items[0].score).toBeGreaterThan(0);
    // Todos os termos precisam aparecer.
    expect((await search({ q: "fonte spooler" })).total).toBe(0);
  });

  it("filtros de categoria e período de conclusão; página além do fim volta para a última", async () => {
    expect((await search({ categoryId: ids.impressoras })).items.map((i) => i.number)).toEqual([t.impressora.number]);
    expect((await search({ closedFrom: "2026-03-13" })).items.map((i) => i.number)).toEqual([t.acao.number]);
    const beyond = await search({ page: 5 });
    expect(beyond).toMatchObject({ page: 1, total: 3 });
    expect(beyond.items).toHaveLength(3);
  });
});

describe("problemas recorrentes", () => {
  it("agrupa PRs semelhantes do período, com panorama por categoria, setor e mês", async () => {
    const day = (d: number) => new Date(Date.UTC(2026, 3, d, 15)); // abril/2026, 12h em Brasília
    const open = (title: string, requesterId: number, categoryId: number, d: number) =>
      createTicket(db, requesterId, { title, description: "Descrição do problema.", requesterId, categoryId, priorityId: ids.baixa }, { now: day(d) });
    await open("Impressora não imprime", ids.ana, ids.impressoras, 1);
    await open("Impressoras não imprimem", ids.joao, ids.impressoras, 2);
    await open("Impressora nao imprime", ids.ana, ids.hardware, 20);
    await open("Papel atolado na impressora", ids.ana, ids.impressoras, 3); // mesma categoria, outro problema
    await open("Usuário bloqueado", ids.joao, ids.hardware, 4);
    await open("Usuários bloqueados", ids.joao, ids.hardware, 5);

    const filters = { ...parseRecurrenceFilters({ de: "2026-04-01", ate: "2026-04-30" }).filters, min: 2 };
    const r = await getRecurrenceReport(db, filters, day(28));
    expect(r).toMatchObject({ analyzed: 6, limited: false, recurringTickets: 5 });
    expect(r.groups.map((g) => [g.label, g.count])).toEqual([
      ["Impressora não imprime", 3],
      ["Usuário bloqueado", 2],
    ]);
    expect(r.byCategory).toEqual([
      { name: "Hardware", total: 3, recurring: 3 },
      { name: "Impressoras", total: 3, recurring: 2 },
    ]);
    expect(r.bySector.map((s) => [s.name, s.total, s.recurring])).toEqual([
      ["Recursos Humanos", 3, 3],
      ["Financeiro", 3, 2],
    ]);
    expect(r.monthly).toEqual([{ month: "2026-04", total: 6, recurring: 5 }]);

    // Filtro por setor e mínimo maior.
    const onlyFin = await getRecurrenceReport(db, { ...filters, sectorId: ids.fin }, day(28));
    expect(onlyFin.groups.map((g) => [g.label, g.count])).toEqual([["Impressora não imprime", 2]]);
    expect((await getRecurrenceReport(db, { ...filters, min: 3 }, day(28))).groups).toHaveLength(1);
  });
});

describe("estatísticas históricas", () => {
  it("indicadores do período batem com o Dashboard e com o histórico registrado", async () => {
    const now = at(500);
    const { window, error } = resolveStatsPeriod(parseStatsFilters({ periodo: "personalizado", de: "2026-03-10", ate: "2026-03-13" }).filters, now);
    expect(error).toBeNull();
    const s = await getHistoryStats(db, window);
    // 6 abertos (impressora, computador, senha, teclado, aberto, acao); 3 concluídos (a impressora, reaberta, conta uma vez).
    expect(s).toMatchObject({ registered: 6, concluded: 3, cancelled: 1, reopened: 1, avgResolutionMinutes: 12 * 60, onTime: 2, late: 1 });
    expect(s.onTimePercent).toBeCloseTo(200 / 3);
    expect(s.avgAssigneeChanges).toBeCloseTo(2 / 6); // transferência do computador e remoção no teclado
    expect(s.monthly).toEqual([
      expect.objectContaining({ month: "2026-03", registered: 6, concluded: 3, cancelled: 1, reopened: 1 }),
    ]);
    expect(s.topTechnicians.map((t) => [t.name, t.concluded])).toEqual([
      ["Tecnico Um", 2],
      ["Tecnico Dois", 1],
    ]);
    expect(s.byPriority.map((p) => [p.name, p.registered])).toEqual([
      ["Alta", 4], // "aberto" teve a prioridade elevada para Alta no teste do detalhe
      ["Baixa", 2],
    ]);
    // Mesmas regras do Dashboard: registrados e concluídos iguais aos cards.
    const cards = await getIndicatorCards(db, resolvePeriod({ periodo: "personalizado", de: "2026-03-10", ate: "2026-03-13" }, now));
    expect([cards.registered.current, cards.concluded.current]).toEqual([s.registered, s.concluded]);
  });

  it("comparação com período sem dados não mostra variação", async () => {
    const empty = await getHistoryStats(db, { start: new Date("2020-01-01T03:00:00Z"), end: new Date("2020-02-01T03:00:00Z") });
    expect(empty).toMatchObject({ registered: 0, concluded: 0, avgResolutionMinutes: null, onTimePercent: null, avgAssigneeChanges: null });
    const current = await getHistoryStats(db, { start: new Date("2026-03-10T03:00:00Z"), end: new Date("2026-03-14T03:00:00Z") });
    expect(comparePeriods(current, empty)).toMatchObject({ sufficient: false, avgResolution: null, onTimePoints: null });
  });
});

describe("exportação de relatórios", () => {
  const viewer = { name: "Tecnico Um", role: "TECNICO" as const };
  const now = () => at(500);

  async function sheets(body: Buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(body as unknown as ArrayBuffer);
    return wb;
  }

  it("listagem: mesmas linhas da consulta, datas como datas (Brasília) e números como números", async () => {
    const params = { status: "encerrados" };
    const report = (await buildReport(db, "listagem", params, viewer, now()))!;
    const consulta = await listHistory(db, { ...parseHistoryFilters(params).filters, page: 1 }, { pageSize: 10_000 });
    const table = report.sections.find((s) => s.kind === "table")!;
    expect(table.kind === "table" && table.rows.map((r) => r.number)).toEqual(consulta.items.map((i) => i.number));
    expect(report.filters).toContainEqual({ label: "Status", value: "Encerrados (concluídos e cancelados)" });

    const xlsx = await renderReport(report, "xlsx");
    expect(xlsx.fileName).toMatch(/^historico-prs-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const wb = await sheets(xlsx.body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Identificação", "PRs"]);
    const ws = wb.getWorksheet("PRs")!;
    expect(ws.getRow(1).getCell(1).value).toBe("Número");
    const row = ws.getRow(2);
    const opened = row.getCell(9).value as Date; // Abertura
    expect(opened).toBeInstanceOf(Date);
    const first = consulta.items[0];
    // Horário de parede de Brasília (UTC-3).
    expect(opened.getTime()).toBe(first.openedAt.getTime() - 3 * 60 * 60_000);
    expect(typeof row.getCell(13).value).toBe("number"); // Atribuições
    expect(ws.autoFilter).toBeTruthy();

    const pdf = await renderReport(report, "pdf");
    expect(pdf.body.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.contentType).toBe("application/pdf");
  });

  it("histórico individual: linha do tempo, responsáveis, prioridades e comentários (internos só para a equipe)", async () => {
    const report = (await buildReport(db, "pr", { numero: t.acao.number.toLowerCase() }, viewer, now()))!;
    const titles = report.sections.map((s) => s.title);
    expect(titles).toEqual(["Identificação e atendimento", "Descrição", "Resultado", "Linha do tempo", "Responsáveis", "Prioridades e SLA", "Comentários"]);
    const comments = report.sections.find((s) => s.title === "Comentários");
    expect(comments?.kind === "table" && comments.rows.map((r) => [r.body, r.visibility])).toEqual([["Nota interna", "Interno"]]);
    const wb = await sheets((await renderReport(report, "xlsx")).body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Identificação", "Linha do tempo", "Responsáveis", "Prioridades e SLA", "Comentários"]);
    expect(await buildReport(db, "pr", { numero: "PR-2026-9999" }, viewer, now())).toBeNull();
    expect(await buildReport(db, "pr", {}, viewer, now())).toBeNull();
  });

  it("soluções, recorrentes e indicadores geram Excel e PDF", async () => {
    for (const [kind, params] of [
      ["solucoes", { busca: "spooler" }],
      ["recorrentes", { de: "2026-04-01", ate: "2026-04-30", minimo: "2" }],
      ["estatisticas", { periodo: "personalizado", de: "2026-03-10", ate: "2026-03-13" }],
    ] as const) {
      const report = (await buildReport(db, kind, params, viewer, now()))!;
      const xlsx = await renderReport(report, "xlsx");
      expect((await sheets(xlsx.body)).worksheets.length).toBeGreaterThan(1);
      expect((await renderReport(report, "pdf")).body.subarray(0, 5).toString()).toBe("%PDF-");
    }
    const solutions = (await buildReport(db, "solucoes", { busca: "spooler" }, viewer, now()))!;
    const table = solutions.sections.find((s) => s.kind === "table");
    expect(table?.kind === "table" && table.rows.map((r) => [r.number, r.solution, r.previous])).toEqual([
      [t.impressora.number, "Driver reinstalado", "Spooler reiniciado"],
    ]);
  });
});
