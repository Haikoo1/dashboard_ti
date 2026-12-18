// Vínculo de artigos com PRs e solução como base de artigo, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError, articleScope } from "@/modules/knowledge/domain/rules";
import { buildSolutionDraft } from "@/modules/knowledge/domain/tickets";
import { getArticleTickets, getArticlesByTickets, getTicketArticles, getTicketSolution, suggestArticlesForTicket } from "@/modules/knowledge/queries/tickets";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { addComment, changeTicketStatus, createTicket, reopenTicket } from "@/modules/tickets/service/ticket-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; requester: number; cat: number; type: number; ticketCat: number; prio: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Ana", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
    ticketCat: (await db.category.create({ data: { name: "Hardware" } })).id,
    prio: (await db.priority.create({ data: { name: "Média", level: 3, color: "#888888", responseSlaMinutes: 240, resolutionSlaMinutes: 1440 } })).id,
  };
});

async function ticket(title = "Impressora do financeiro não imprime") {
  const sector = await db.sector.findFirstOrThrow();
  return createTicket(db, ids.tech, { title, description: "A impressora parou de imprimir desde cedo.", requesterName: "Ana", sectorId: sector.id, categoryId: ids.ticketCat, priorityId: ids.prio });
}
async function conclude(ticketId: number, solution = "Reiniciado o serviço de spooler e limpa a fila.") {
  await changeTicketStatus(db, ids.tech, { ticketId, to: "EM_ANDAMENTO" });
  await addComment(db, ids.tech, { ticketId, body: "Comentário interno que não deve ir para o artigo" });
  return changeTicketStatus(db, ids.tech, { ticketId, to: "CONCLUIDO", detail: solution, notes: "Observação final reservada" });
}
const base = (over: Record<string, unknown> = {}) => ({
  title: "Impressora não imprime: spooler",
  summary: "Como limpar a fila e reiniciar o spooler.",
  content: "## Passos\n\nReinicie o spooler.",
  typeId: ids.type,
  categoryId: ids.cat,
  visibility: "TODOS" as const,
  ...over,
});
const code = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof KnowledgeError ? e.code : "OUTRO"));

describe("vínculo com PRs", () => {
  it("cria o artigo já vinculado aos PRs informados (manual por padrão)", async () => {
    const a = await ticket();
    const b = await ticket("Outro problema");
    const article = await createArticle(db, ids.tech, base({ tickets: `${a.number}, ${b.number.toLowerCase()}` }));
    const links = await getArticleTickets(db, article.id);
    expect(links.map((l) => [l.number, l.origin])).toEqual([[a.number, "MANUAL"], [b.number, "MANUAL"]]);
  });

  it("artigo criado a partir da solução guarda a origem SOLUCAO", async () => {
    const t = await ticket();
    const article = await createArticle(db, ids.tech, base({ tickets: t.number, fromSolution: "1" }));
    expect((await getArticleTickets(db, article.id))[0].origin).toBe("SOLUCAO");
  });

  it("recusa PR inexistente e número fora do formato", async () => {
    expect(await code(createArticle(db, ids.tech, base({ tickets: "PR-2026-9999" })))).toBe("DADOS_INVALIDOS");
    expect(await code(createArticle(db, ids.tech, base({ tickets: "123" })))).toBe("DADOS_INVALIDOS");
    expect(await db.kbArticle.count()).toBe(0);
  });

  it("editar sincroniza a lista: o que sai é desvinculado e o que fica mantém a origem", async () => {
    const a = await ticket();
    const b = await ticket("Outro problema");
    const article = await createArticle(db, ids.tech, base({ tickets: a.number, fromSolution: "1" }));
    await updateArticle(db, ids.tech, { ...base({ tickets: `${a.number}, ${b.number}` }), id: article.id });
    const both = await getArticleTickets(db, article.id);
    expect(both.map((l) => [l.number, l.origin])).toEqual([[a.number, "SOLUCAO"], [b.number, "MANUAL"]]);
    await updateArticle(db, ids.tech, { ...base({ tickets: b.number }), id: article.id });
    expect((await getArticleTickets(db, article.id)).map((l) => l.number)).toEqual([b.number]);
  });

  it("mudar só os PRs vinculados não gera versão do texto", async () => {
    const t = await ticket();
    const article = await createArticle(db, ids.tech, base());
    await changeArticleStatus(db, ids.admin, { id: article.id, to: "PUBLICADO" });
    await updateArticle(db, ids.admin, { ...base({ tickets: t.number }), id: article.id });
    expect((await db.kbArticle.findUniqueOrThrow({ where: { id: article.id } })).currentVersion).toBe(1);
    expect(await getArticleTickets(db, article.id)).toHaveLength(1);
  });

  it("criar e vincular nunca altera o PR", async () => {
    const t = await ticket();
    await conclude(t.id);
    const snapshot = async () => ({
      row: await db.ticket.findUniqueOrThrow({ where: { id: t.id } }),
      events: await db.ticketEvent.count({ where: { ticketId: t.id } }),
      comments: await db.ticketComment.count({ where: { ticketId: t.id } }),
    });
    const before = await snapshot();
    const article = await createArticle(db, ids.tech, base({ tickets: t.number, fromSolution: "1" }));
    await updateArticle(db, ids.tech, { ...base({ tickets: "" }), id: article.id });
    expect(await snapshot()).toEqual(before);
  });
});

describe("solução do PR como base do artigo", () => {
  it("lê título, descrição e a solução definitiva de um PR concluído", async () => {
    const t = await ticket();
    await conclude(t.id);
    const source = await getTicketSolution(db, t.number);
    expect(source).toMatchObject({ number: t.number, title: "Impressora do financeiro não imprime", solution: "Reiniciado o serviço de spooler e limpa a fila.", categoryName: "Hardware" });
    expect(source?.closedAt).toBeInstanceOf(Date);
  });

  it("não devolve comentários, observações finais nem dados de pessoas", async () => {
    const t = await ticket();
    await conclude(t.id);
    const source = await getTicketSolution(db, t.number);
    const text = JSON.stringify(source);
    expect(text).not.toContain("Comentário interno");
    expect(text).not.toContain("Observação final");
    expect(text).not.toContain("Ana");
    const draft = buildSolutionDraft({ ...source!, closedOn: "01/12/2026" });
    expect(JSON.stringify(draft)).not.toContain("Comentário interno");
    expect(JSON.stringify(draft)).not.toContain("Observação final");
  });

  it("usa a última conclusão quando o PR foi reaberto", async () => {
    const t = await ticket();
    await conclude(t.id, "Primeira solução, que não resolveu");
    await reopenTicket(db, ids.tech, { ticketId: t.id, reason: "Voltou a falhar" });
    await changeTicketStatus(db, ids.tech, { ticketId: t.id, to: "CONCLUIDO", detail: "Solução definitiva: trocado o cabo" });
    expect((await getTicketSolution(db, t.number))?.solution).toBe("Solução definitiva: trocado o cabo");
  });

  it("PR aberto, cancelado ou inexistente não serve de base", async () => {
    const open = await ticket();
    expect(await getTicketSolution(db, open.number)).toBeNull();
    const cancelled = await ticket("Cancelado");
    await changeTicketStatus(db, ids.tech, { ticketId: cancelled.id, to: "CANCELADO", detail: "Duplicado" });
    expect(await getTicketSolution(db, cancelled.number)).toBeNull();
    expect(await getTicketSolution(db, "PR-2026-9999")).toBeNull();
  });
});

describe("artigos de um PR", () => {
  it("cada perfil vê só os artigos que pode ler", async () => {
    const t = await ticket();
    const open = await createArticle(db, ids.tech, base({ title: "Artigo aberto a todos", tickets: t.number }));
    const internal = await createArticle(db, ids.tech, base({ title: "Artigo só da equipe", visibility: "EQUIPE_TI", tickets: t.number }));
    const draft = await createArticle(db, ids.tech, base({ title: "Rascunho do técnico", tickets: t.number }));
    for (const a of [open, internal]) await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
    expect(draft.status).toBe("RASCUNHO");

    const names = async (viewer: { id: number; role: "ADMIN" | "TECNICO" | "SOLICITANTE" }) =>
      (await getTicketArticles(db, articleScope({ ...viewer, active: true })!, t.id)).map((l) => l.title).sort();
    expect(await names({ id: ids.requester, role: "SOLICITANTE" })).toEqual(["Artigo aberto a todos"]);
    expect(await names({ id: ids.tech, role: "TECNICO" })).toEqual(["Artigo aberto a todos", "Artigo só da equipe", "Rascunho do técnico"]);
    expect(await names({ id: ids.admin, role: "ADMIN" })).toHaveLength(3);
  });

  it("consulta vários PRs de uma vez", async () => {
    const a = await ticket();
    const b = await ticket("Outro");
    const article = await createArticle(db, ids.tech, base({ tickets: `${a.number}, ${b.number}` }));
    await changeArticleStatus(db, ids.admin, { id: article.id, to: "PUBLICADO" });
    const map = await getArticlesByTickets(db, articleScope({ id: ids.tech, role: "TECNICO", active: true })!, [a.id, b.id, 999999]);
    expect(map.get(a.id)?.map((x) => x.slug)).toEqual([article.slug]);
    expect(map.get(b.id)).toHaveLength(1);
    expect(map.has(999999)).toBe(false);
  });

  it("sugere artigos parecidos com o título do PR, sem repetir os já vinculados", async () => {
    const t = await ticket("Impressora não imprime");
    const linked = await createArticle(db, ids.tech, base({ title: "Impressora não imprime: spooler", tickets: t.number }));
    const other = await createArticle(db, ids.tech, base({ title: "Impressora não imprime: cabo USB", summary: "Confira o cabo USB da impressora." }));
    for (const a of [linked, other]) await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
    const scope = articleScope({ id: ids.requester, role: "SOLICITANTE", active: true })!;
    const suggestions = await suggestArticlesForTicket(db, scope, t.title, [linked.slug]);
    expect(suggestions.map((s) => s.slug)).toEqual([other.slug]);
  });
});
