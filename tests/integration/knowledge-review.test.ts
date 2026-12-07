// Restaurar versões, sugestões de atualização e fila de revisão, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError } from "@/modules/knowledge/domain/rules";
import { getReviewQueue, listVersions } from "@/modules/knowledge/queries/review";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { createSuggestion, decideSuggestion, restoreVersion } from "@/modules/knowledge/service/review-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; tech2: number; requester: number; cat: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    tech2: await user("Outro", "TECNICO"),
    requester: await user("Ana", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
  };
});

const base = () => ({ summary: "Resumo do artigo de teste.", typeId: ids.type, categoryId: ids.cat, visibility: "TODOS" as const });

/** Artigo publicado na versão 1. */
async function published(content = "linha 1\nlinha 2") {
  const a = await createArticle(db, ids.tech, { ...base(), title: "Artigo de teste", content });
  return changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
}
const edit = (id: number, content: string, changeNote?: string) =>
  updateArticle(db, ids.admin, { ...base(), id, title: "Artigo de teste", content, changeNote });
const suggestion = (articleId: number, content = "linha 1\nlinha 2\nlinha 3", actor = ids.tech) =>
  createSuggestion(db, actor, { articleId, title: "Artigo de teste", summary: "Resumo do artigo de teste.", content, reason: "Faltava a terceira etapa" });
const reload = (id: number) => db.kbArticle.findUniqueOrThrow({ where: { id } });
const code = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof KnowledgeError ? e.code : "OUTRO"));

describe("restaurar versão", () => {
  it("cria versão nova com o texto antigo e guarda de onde veio", async () => {
    const a = await published("original");
    await edit(a.id, "alterado", "Mudou");
    const restored = await restoreVersion(db, ids.admin, { articleId: a.id, number: 1 });
    expect(restored.content).toBe("original");
    expect(restored.currentVersion).toBe(3);
    const versions = await listVersions(db, a.id);
    expect(versions.map((v) => v.number)).toEqual([3, 2, 1]);
    expect(versions[0]).toMatchObject({ restoredFromNumber: 1, changeNote: "Restaurada da versão 1" });
    expect(versions[0].author.name).toBe("Admin");
  });

  it("só o administrador restaura", async () => {
    const a = await published("original");
    await edit(a.id, "alterado");
    expect(await code(restoreVersion(db, ids.tech, { articleId: a.id, number: 1 }))).toBe("SEM_PERMISSAO");
    expect(await code(restoreVersion(db, ids.requester, { articleId: a.id, number: 1 }))).toBe("SEM_PERMISSAO");
  });

  it("recusa versão inexistente, texto igual ao atual e artigo arquivado", async () => {
    const a = await published("original");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 9 }))).toBe("NAO_ENCONTRADO");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1 }))).toBe("DADOS_INVALIDOS");
    await edit(a.id, "alterado");
    await changeArticleStatus(db, ids.admin, { id: a.id, to: "ARQUIVADO" });
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1 }))).toBe("TRANSICAO_INVALIDA");
  });

  it("detecta edição simultânea pelo expectedUpdatedAt", async () => {
    const a = await published("original");
    const antigo = (await reload(a.id)).updatedAt;
    await edit(a.id, "alterado");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1, expectedUpdatedAt: antigo }))).toBe("CONFLITO");
  });

  it("versões continuam sem poder ser alteradas ou apagadas no banco", async () => {
    const a = await published("original");
    await expect(db.kbArticleVersion.deleteMany({ where: { articleId: a.id } })).rejects.toThrow();
    await expect(db.kbArticleVersion.updateMany({ where: { articleId: a.id }, data: { title: "x" } })).rejects.toThrow();
  });
});

describe("sugestão de atualização", () => {
  it("técnico sugere em artigo publicado e a sugestão nasce pendente na versão atual", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    expect(s).toMatchObject({ status: "PENDENTE", baseVersion: 1, authorId: ids.tech, decidedById: null });
    expect((await reload(a.id)).content).toBe("linha 1\nlinha 2");
  });

  it("não vale para administrador, solicitante, rascunho, texto igual ou sem motivo", async () => {
    const a = await published();
    expect(await code(suggestion(a.id, "x", ids.admin))).toBe("SEM_PERMISSAO");
    expect(await code(suggestion(a.id, "x", ids.requester))).toBe("SEM_PERMISSAO");
    expect(await code(suggestion(a.id, "linha 1\nlinha 2"))).toBe("DADOS_INVALIDOS");
    expect(await code(createSuggestion(db, ids.tech, { articleId: a.id, title: "Artigo de teste", summary: "Resumo do artigo de teste.", content: "novo", reason: "" }))).toBe("DADOS_INVALIDOS");
    const draft = await createArticle(db, ids.tech, { ...base(), title: "Rascunho novo", content: "x" });
    expect(await code(suggestion(draft.id, "y"))).toBe("SEM_PERMISSAO");
  });

  it("técnico sem acesso ao artigo não o enxerga", async () => {
    const a = await published();
    await db.kbArticle.update({ where: { id: a.id }, data: { visibility: "SOMENTE_ADMIN" } });
    expect(await code(suggestion(a.id))).toBe("NAO_ENCONTRADO");
  });

  it("texto igual ao do artigo é recusado mesmo vindo do navegador com quebras CRLF", async () => {
    const a = await published("linha 1\nlinha 2");
    expect(await code(suggestion(a.id, "linha 1\r\nlinha 2"))).toBe("DADOS_INVALIDOS");
    const s = await suggestion(a.id, "linha 1\r\nlinha 2\r\nlinha 3");
    expect(s.content).toBe("linha 1\nlinha 2\nlinha 3");
  });

  it("uma sugestão pendente por pessoa; outra pessoa pode sugerir", async () => {
    const a = await published();
    await suggestion(a.id);
    expect(await code(suggestion(a.id, "outro texto"))).toBe("DUPLICADO");
    await suggestion(a.id, "texto de outra pessoa", ids.tech2);
  });

  it("aplicar gera versão nova creditada a quem sugeriu e fecha a sugestão", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    const now = new Date("2026-12-08T12:00:00Z");
    const done = await decideSuggestion(db, ids.admin, { id: s.id, decision: "APLICAR" }, { now });
    expect(done).toMatchObject({ status: "APLICADA", decidedById: ids.admin, decidedAt: now });
    const article = await reload(a.id);
    expect(article).toMatchObject({ content: "linha 1\nlinha 2\nlinha 3", currentVersion: 2 });
    const [latest] = await listVersions(db, a.id);
    expect(latest.author.name).toBe("Tecnico");
    expect(latest.changeNote).toBe("Sugestão aprovada: Faltava a terceira etapa");
  });

  it("recusar exige motivo e não mexe no artigo", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    expect(await code(decideSuggestion(db, ids.admin, { id: s.id, decision: "RECUSAR" }))).toBe("DADOS_INVALIDOS");
    const done = await decideSuggestion(db, ids.admin, { id: s.id, decision: "RECUSAR", note: "Já está coberto em outro artigo" });
    expect(done).toMatchObject({ status: "RECUSADA", decisionNote: "Já está coberto em outro artigo" });
    expect((await reload(a.id)).currentVersion).toBe(1);
  });

  it("só o administrador decide, e uma sugestão decidida não decide de novo", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    expect(await code(decideSuggestion(db, ids.tech, { id: s.id, decision: "APLICAR" }))).toBe("SEM_PERMISSAO");
    await decideSuggestion(db, ids.admin, { id: s.id, decision: "APLICAR" });
    expect(await code(decideSuggestion(db, ids.admin, { id: s.id, decision: "RECUSAR", note: "tarde" }))).toBe("TRANSICAO_INVALIDA");
    expect(await code(decideSuggestion(db, ids.admin, { id: 9999, decision: "APLICAR" }))).toBe("NAO_ENCONTRADO");
  });

  it("não aplica sugestão feita sobre uma versão que já mudou", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    await edit(a.id, "linha 1\nlinha 2 corrigida");
    expect(await code(decideSuggestion(db, ids.admin, { id: s.id, decision: "APLICAR" }))).toBe("CONFLITO");
    expect((await db.kbSuggestion.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("PENDENTE");
    await decideSuggestion(db, ids.admin, { id: s.id, decision: "RECUSAR", note: "Artigo mudou" });
  });

  it("não aplica em artigo que deixou de estar publicado", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    await changeArticleStatus(db, ids.admin, { id: a.id, to: "ARQUIVADO" });
    expect(await code(decideSuggestion(db, ids.admin, { id: s.id, decision: "APLICAR" }))).toBe("TRANSICAO_INVALIDA");
  });

  it("o banco impede apagar sugestão e mudar uma já decidida", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    await expect(db.kbSuggestion.delete({ where: { id: s.id } })).rejects.toThrow();
    await decideSuggestion(db, ids.admin, { id: s.id, decision: "APLICAR" });
    await expect(db.kbSuggestion.update({ where: { id: s.id }, data: { reason: "reescrito" } })).rejects.toThrow();
  });

  it("o banco recusa decisão incompleta", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    await expect(db.kbSuggestion.update({ where: { id: s.id }, data: { status: "APLICADA" } })).rejects.toThrow();
  });
});

describe("fila de revisão", () => {
  it("administrador vê tudo que espera; técnico só o que é dele", async () => {
    const a = await published();
    const s1 = await suggestion(a.id);
    await suggestion(a.id, "texto de outra pessoa", ids.tech2);
    const draft = await createArticle(db, ids.tech, { ...base(), title: "Em revisão do técnico", content: "x" });
    await changeArticleStatus(db, ids.tech, { id: draft.id, to: "EM_REVISAO" });
    const other = await createArticle(db, ids.tech2, { ...base(), title: "Em revisão do outro", content: "x" });
    await changeArticleStatus(db, ids.tech2, { id: other.id, to: "EM_REVISAO" });

    const admin = await getReviewQueue(db, { id: ids.admin, role: "ADMIN" });
    expect(admin.inReview).toHaveLength(2);
    expect(admin.suggestions).toHaveLength(2);

    const tech = await getReviewQueue(db, { id: ids.tech, role: "TECNICO" });
    expect(tech.inReview.map((r) => r.title)).toEqual(["Em revisão do técnico"]);
    expect(tech.suggestions.map((s) => s.id)).toEqual([s1.id]);
  });

  it("sugestão decidida sai da fila do administrador e continua visível ao autor com a decisão", async () => {
    const a = await published();
    const s = await suggestion(a.id);
    await decideSuggestion(db, ids.admin, { id: s.id, decision: "RECUSAR", note: "Sem necessidade" });
    expect((await getReviewQueue(db, { id: ids.admin, role: "ADMIN" })).suggestions).toHaveLength(0);
    const own = (await getReviewQueue(db, { id: ids.tech, role: "TECNICO" })).suggestions;
    expect(own[0]).toMatchObject({ status: "RECUSADA", decisionNote: "Sem necessidade" });
  });
});
