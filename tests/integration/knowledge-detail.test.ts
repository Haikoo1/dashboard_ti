// Página do artigo: consultas, artigos relacionados e visibilidade, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { articleScope } from "@/modules/knowledge/domain/rules";
import { getArticleBySlug, getRelatedArticles } from "@/modules/knowledge/queries/detail";
import { changeArticleStatus, createArticle } from "@/modules/knowledge/service/article-service";
import { registerArticleView } from "@/modules/knowledge/service/view-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; requester: number; cat: Record<string, number>; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  const cat: Record<string, number> = {};
  for (const name of ["Impressoras", "Redes"]) cat[name] = (await db.kbCategory.create({ data: { name } })).id;
  ids = { admin: await user("Admin", "ADMIN"), tech: await user("Tecnico", "TECNICO"), requester: await user("Ana", "SOLICITANTE"), cat, type: (await db.kbType.create({ data: { name: "Tutorial" } })).id };
});

async function add(title: string, extra: { cat?: string; tags?: string; visibility?: "TODOS" | "EQUIPE_TI" | "SOMENTE_ADMIN"; publish?: boolean } = {}) {
  const a = await createArticle(db, ids.tech, {
    title,
    summary: "Resumo do artigo de teste.",
    content: "# Seção\n\ntexto",
    typeId: ids.type,
    categoryId: ids.cat[extra.cat ?? "Impressoras"],
    visibility: extra.visibility ?? "TODOS",
    tags: extra.tags,
  });
  if (extra.publish !== false) await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
  return a;
}
const views = async (id: number) => (await db.kbArticle.findUniqueOrThrow({ where: { id } })).viewCount;

describe("consultas", () => {
  it("conta a consulta de quem pode ler, mas não a do autor", async () => {
    const a = await add("Artigo aberto");
    expect(await registerArticleView(db, ids.requester, a.id)).toBe(true);
    expect(await registerArticleView(db, ids.admin, a.id)).toBe(true);
    expect(await registerArticleView(db, ids.tech, a.id)).toBe(false);
    expect(await views(a.id)).toBe(2);
  });

  it("não conta rascunho, arquivado, artigo fora da visibilidade, usuário inativo ou inexistente", async () => {
    const draft = await add("Rascunho novo", { publish: false });
    const internal = await add("Interno geral", { visibility: "SOMENTE_ADMIN" });
    const archived = await add("Arquivado");
    await changeArticleStatus(db, ids.admin, { id: archived.id, to: "ARQUIVADO" });
    expect(await registerArticleView(db, ids.admin, draft.id)).toBe(false);
    expect(await registerArticleView(db, ids.requester, internal.id)).toBe(false);
    expect(await registerArticleView(db, ids.admin, archived.id)).toBe(false);
    expect(await registerArticleView(db, 99999, internal.id)).toBe(false);
    expect(await registerArticleView(db, ids.admin, 99999)).toBe(false);
    await db.user.update({ where: { id: ids.requester }, data: { active: false } });
    const open = await add("Artigo aberto");
    expect(await registerArticleView(db, ids.requester, open.id)).toBe(false);
    expect(await views(draft.id) + (await views(internal.id)) + (await views(archived.id)) + (await views(open.id))).toBe(0);
  });
});

describe("página e relacionados", () => {
  it("busca pelo endereço e traz categoria, tipo, autor e tags", async () => {
    const a = await add("Como trocar o toner", { tags: "toner, hp" });
    const found = await getArticleBySlug(db, a.slug);
    expect(found).toMatchObject({ category: { name: "Impressoras" }, type: { name: "Tutorial" }, author: { name: "Tecnico" } });
    expect(found?.tags.map((t) => t.tag.name).sort()).toEqual(["hp", "toner"]);
    expect(await getArticleBySlug(db, "nao-existe")).toBeNull();
  });

  it("relacionados: tags em comum pesam mais que a categoria, sem o próprio artigo", async () => {
    const base = await add("Artigo base", { tags: "toner, hp" });
    await add("Mesma categoria", { cat: "Impressoras" });
    await add("Duas tags", { cat: "Redes", tags: "toner, hp" });
    await add("Uma tag", { cat: "Redes", tags: "toner" });
    await add("Sem relação", { cat: "Redes", tags: "outra" });
    const full = (await getArticleBySlug(db, base.slug))!;
    const related = await getRelatedArticles(db, articleScope({ id: ids.admin, role: "ADMIN", active: true })!, full);
    expect(related.map((r) => r.title)).toEqual(["Duas tags", "Uma tag", "Mesma categoria"]);
    expect(related.map((r) => r.shared)).toEqual([2, 1, 0]);
  });

  it("relacionados respeitam a visibilidade e só trazem publicados", async () => {
    const base = await add("Artigo base", { tags: "a" });
    await add("Interno geral", { tags: "a", visibility: "SOMENTE_ADMIN" });
    await add("Rascunho novo", { tags: "a", publish: false });
    await add("Artigo aberto", { tags: "a" });
    const full = (await getArticleBySlug(db, base.slug))!;
    const asRequester = await getRelatedArticles(db, articleScope({ id: ids.requester, role: "SOLICITANTE", active: true })!, full);
    expect(asRequester.map((r) => r.title)).toEqual(["Artigo aberto"]);
    const asAdmin = await getRelatedArticles(db, articleScope({ id: ids.admin, role: "ADMIN", active: true })!, full);
    expect(asAdmin.map((r) => r.title).sort()).toEqual(["Artigo aberto", "Interno geral"]);
  });

  it("respeita o limite", async () => {
    const base = await add("Artigo base", { tags: "x" });
    for (let i = 1; i <= 7; i++) await add(`Outro artigo ${i}`, { tags: "x" });
    const full = (await getArticleBySlug(db, base.slug))!;
    expect(await getRelatedArticles(db, articleScope({ id: ids.admin, role: "ADMIN", active: true })!, full, 5)).toHaveLength(5);
  });
});
