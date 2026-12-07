// "Foi útil?" e indicadores, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError, type ArticleScope } from "@/modules/knowledge/domain/rules";
import { getArticleRating, getRatingIndicators } from "@/modules/knowledge/queries/ratings";
import { changeArticleStatus, createArticle } from "@/modules/knowledge/service/article-service";
import { rateArticle, removeRating } from "@/modules/knowledge/service/rating-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; tech2: number; ana: number; bia: number; cat: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    tech2: await user("Outro", "TECNICO"),
    ana: await user("Ana", "SOLICITANTE"),
    bia: await user("Bia", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
  };
});

async function article(title: string, visibility: "TODOS" | "EQUIPE_TI" = "TODOS", publish = true) {
  const a = await createArticle(db, ids.tech, { title, summary: "Resumo do artigo.", content: "texto", typeId: ids.type, categoryId: ids.cat, visibility });
  return publish ? changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" }) : a;
}
const code = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof KnowledgeError ? e.code : "OUTRO"));

describe("avaliar artigo", () => {
  it("um voto por usuário: votar de novo troca o anterior", async () => {
    const a = await article("Artigo A");
    await rateArticle(db, ids.ana, { articleId: a.id, helpful: true });
    await rateArticle(db, ids.ana, { articleId: a.id, helpful: false, reason: "Faltou o passo 3" });
    expect(await db.kbRating.count()).toBe(1);
    const r = await getArticleRating(db, a.id, ids.ana);
    expect(r).toMatchObject({ helpful: 0, notHelpful: 1, mine: { helpful: false, reason: "Faltou o passo 3" } });
  });

  it("motivo só fica em voto negativo", async () => {
    const a = await article("Artigo A");
    const r = await rateArticle(db, ids.ana, { articleId: a.id, helpful: true, reason: "ignorado" });
    expect(r.reason).toBeNull();
  });

  it("motivo longo é recusado", async () => {
    const a = await article("Artigo A");
    expect(await code(rateArticle(db, ids.ana, { articleId: a.id, helpful: false, reason: "x".repeat(201) }))).toBe("DADOS_INVALIDOS");
  });

  it("autor não avalia o próprio artigo", async () => {
    const a = await article("Artigo A");
    expect(await code(rateArticle(db, ids.tech, { articleId: a.id, helpful: true }))).toBe("SEM_PERMISSAO");
  });

  it("só artigo publicado e legível", async () => {
    const draft = await article("Artigo rascunho", "TODOS", false);
    expect(await code(rateArticle(db, ids.admin, { articleId: draft.id, helpful: true }))).toBe("SEM_PERMISSAO");
    const internal = await article("Artigo interno", "EQUIPE_TI");
    expect(await code(rateArticle(db, ids.ana, { articleId: internal.id, helpful: true }))).toBe("SEM_PERMISSAO");
    expect(await code(rateArticle(db, ids.tech2, { articleId: internal.id, helpful: true }))).toBeNull();
    expect(await code(rateArticle(db, ids.ana, { articleId: 9999, helpful: true }))).toBe("NAO_ENCONTRADO");
  });

  it("remover o voto apaga só o do usuário", async () => {
    const a = await article("Artigo A");
    await rateArticle(db, ids.ana, { articleId: a.id, helpful: true });
    await rateArticle(db, ids.bia, { articleId: a.id, helpful: false });
    await removeRating(db, ids.ana, a.id);
    expect(await getArticleRating(db, a.id, ids.ana)).toMatchObject({ helpful: 0, notHelpful: 1, mine: null });
  });
});

describe("indicadores", () => {
  it("totais, ranking mínimo de 3 votos, atenção e artigos sem voto", async () => {
    const good = await article("Artigo bom");
    const bad = await article("Artigo ruim");
    const few = await article("Poucos votos");
    await article("Artigo sem voto");
    const voters = [ids.ana, ids.bia, ids.tech2];
    for (const u of voters) await rateArticle(db, u, { articleId: good.id, helpful: true });
    for (const u of voters) await rateArticle(db, u, { articleId: bad.id, helpful: false, reason: `motivo ${u}` });
    await rateArticle(db, ids.ana, { articleId: few.id, helpful: false });

    const ind = await getRatingIndicators(db, { kind: "all" });
    expect(ind).toMatchObject({ votes: 7, rated: 3, unrated: 1 });
    expect(ind.percent).toBe(43);
    expect(ind.best.map((x) => x.title)).toEqual(["Artigo bom"]);
    expect(ind.attention.map((x) => x.title)).toEqual(["Artigo ruim"]);
    expect(ind.recentReasons).toHaveLength(3);
  });

  it("respeita o escopo de leitura", async () => {
    const internal = await article("Artigo interno", "EQUIPE_TI");
    await rateArticle(db, ids.tech2, { articleId: internal.id, helpful: true });
    const requesterScope: ArticleScope = { kind: "limited", publishedVisibilities: ["TODOS"], ownAuthorId: null };
    expect((await getRatingIndicators(db, requesterScope)).votes).toBe(0);
    expect((await getRatingIndicators(db, { kind: "all" })).votes).toBe(1);
  });
});
