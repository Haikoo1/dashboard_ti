// Cadastro, edição, versões, status e taxonomia da Base de Conhecimento, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError } from "@/modules/knowledge/domain/rules";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { createCategory, createType, updateCategory, updateTag, updateType } from "@/modules/knowledge/service/taxonomy-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; other: number; requester: number; category: number; category2: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  const admin = await user("Admin", "ADMIN");
  const tech = await user("Tecnico", "TECNICO");
  const other = await user("Outro", "TECNICO");
  const requester = await user("Ana", "SOLICITANTE");
  const category = (await db.kbCategory.create({ data: { name: "Impressoras" } })).id;
  const category2 = (await db.kbCategory.create({ data: { name: "Redes" } })).id;
  const type = (await db.kbType.create({ data: { name: "Tutorial" } })).id;
  ids = { admin, tech, other, requester, category, category2, type };
});

const input = (extra: Record<string, unknown> = {}) => ({
  title: "Como trocar o toner",
  summary: "Passo a passo para trocar o toner da impressora.",
  content: "# Passos\n\n1. Abra a tampa",
  typeId: ids.type,
  categoryId: ids.category,
  visibility: "EQUIPE_TI" as const,
  ...extra,
});
const failsWith = (promise: Promise<unknown>, code: KnowledgeError["code"], field?: string) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof KnowledgeError && e.code === code && (field === undefined || e.field === field));
const versions = (articleId: number) => db.kbArticleVersion.findMany({ where: { articleId }, orderBy: { number: "asc" } });
const tagNames = async (articleId: number) =>
  (await db.kbArticleTag.findMany({ where: { articleId }, include: { tag: true } })).map((t) => t.tag.name).sort();

describe("cadastro", () => {
  it("nasce como rascunho do autor, com endereço, sem versão e com as tags", async () => {
    const a = await createArticle(db, ids.tech, input({ tags: "Wi-Fi, Impressão, wi fi", keywords: "toner hp" }));
    expect(a).toMatchObject({ slug: "como-trocar-o-toner", status: "RASCUNHO", authorId: ids.tech, visibility: "EQUIPE_TI", currentVersion: 1, featured: false, keywords: "toner hp" });
    expect(await tagNames(a.id)).toEqual(["impressao", "wi-fi"]);
    expect(await versions(a.id)).toHaveLength(0);
  });

  it("título repetido ganha endereço diferente e tags são reaproveitadas", async () => {
    const a = await createArticle(db, ids.tech, input({ tags: "VPN" }));
    const b = await createArticle(db, ids.tech, input({ tags: "vpn" }));
    expect([a.slug, b.slug]).toEqual(["como-trocar-o-toner", "como-trocar-o-toner-2"]);
    expect(await db.kbTag.count()).toBe(1);
  });

  it("só a equipe cria; técnico não destaca", async () => {
    await failsWith(createArticle(db, ids.requester, input()), "SEM_PERMISSAO");
    expect((await createArticle(db, ids.tech, input({ featured: "on" }))).featured).toBe(false);
    expect((await createArticle(db, ids.admin, input({ title: "Outro artigo", featured: "on" }))).featured).toBe(true);
  });

  it("recusa dados inválidos, categoria ou tipo inativos e tag desativada", async () => {
    await failsWith(createArticle(db, ids.tech, input({ title: "abc" })), "DADOS_INVALIDOS", "title");
    await db.kbCategory.update({ where: { id: ids.category2 }, data: { active: false } });
    await failsWith(createArticle(db, ids.tech, input({ categoryId: ids.category2 })), "DADOS_INVALIDOS", "categoryId");
    await failsWith(createArticle(db, ids.tech, input({ categoryId: 99999 })), "DADOS_INVALIDOS", "categoryId");
    await db.kbTag.create({ data: { name: "antiga", displayName: "Antiga", active: false } });
    await failsWith(createArticle(db, ids.tech, input({ tags: "antiga" })), "DADOS_INVALIDOS", "tags");
    await failsWith(createArticle(db, 99999, input()), "USUARIO_INVALIDO");
  });
});

describe("edição e versões", () => {
  it("rascunho é editado no lugar, sem gerar versão", async () => {
    const a = await createArticle(db, ids.tech, input());
    const edited = await updateArticle(db, ids.tech, { ...input({ content: "Novo texto" }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect(edited.content).toBe("Novo texto");
    expect(await versions(a.id)).toHaveLength(0);
  });

  it("sem mudança nada é gravado", async () => {
    const a = await createArticle(db, ids.tech, input({ tags: "a" }));
    const same = await updateArticle(db, ids.tech, { ...input({ tags: "a" }), id: a.id });
    expect(same.updatedAt).toEqual(a.updatedAt);
  });

  it("edição concorrente é recusada", async () => {
    const a = await createArticle(db, ids.tech, input());
    await updateArticle(db, ids.tech, { ...input({ title: "Título atualizado" }), id: a.id });
    await failsWith(updateArticle(db, ids.tech, { ...input({ title: "Outro título" }), id: a.id, expectedUpdatedAt: a.updatedAt }), "CONFLITO");
  });

  it("a primeira publicação fixa a versão 1; depois cada alteração de texto gera uma versão", async () => {
    const a = await createArticle(db, ids.tech, input());
    const published = await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" }, { now: new Date("2026-12-07T12:00:00Z") });
    expect(published).toMatchObject({ status: "PUBLICADO", publishedAt: new Date("2026-12-07T12:00:00Z") });
    expect(await versions(a.id)).toMatchObject([{ number: 1, authorId: ids.tech, changeNote: "Primeira publicação", content: a.content }]);

    const edited = await updateArticle(db, ids.admin, { ...input({ content: "Texto corrigido", changeNote: "Corrige o passo 2" }), id: a.id });
    expect(edited.currentVersion).toBe(2);
    expect(await versions(a.id)).toMatchObject([{ number: 1 }, { number: 2, authorId: ids.admin, content: "Texto corrigido", changeNote: "Corrige o passo 2" }]);

    // Só categoria, tags ou destaque mudaram: sem versão nova.
    const meta = await updateArticle(db, ids.admin, { ...input({ content: "Texto corrigido", categoryId: ids.category2, tags: "novo" }), id: a.id });
    expect(meta.currentVersion).toBe(2);
    expect(await versions(a.id)).toHaveLength(2);
    expect(await tagNames(a.id)).toEqual(["novo"]);
  });

  it("técnico edita o próprio rascunho, não o de outro nem o publicado", async () => {
    const a = await createArticle(db, ids.tech, input());
    await failsWith(updateArticle(db, ids.other, { ...input({ title: "Título de outro" }), id: a.id }), "SEM_PERMISSAO");
    await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
    await failsWith(updateArticle(db, ids.tech, { ...input({ title: "Mudei o publicado" }), id: a.id }), "SEM_PERMISSAO");
    await failsWith(updateArticle(db, ids.tech, { ...input(), id: 99999 }), "NAO_ENCONTRADO");
  });
});

describe("status", () => {
  it("segue rascunho, revisão, publicado, arquivado e volta a rascunho, sem apagar nada", async () => {
    const a = await createArticle(db, ids.tech, input());
    expect((await changeArticleStatus(db, ids.tech, { id: a.id, to: "EM_REVISAO" })).status).toBe("EM_REVISAO");
    expect((await changeArticleStatus(db, ids.admin, { id: a.id, to: "RASCUNHO" })).status).toBe("RASCUNHO");
    await changeArticleStatus(db, ids.tech, { id: a.id, to: "EM_REVISAO" });
    expect((await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" })).publishedAt).not.toBeNull();
    const archived = await changeArticleStatus(db, ids.admin, { id: a.id, to: "ARQUIVADO" }, { now: new Date("2026-12-08T10:00:00Z") });
    expect(archived).toMatchObject({ status: "ARQUIVADO", archivedAt: new Date("2026-12-08T10:00:00Z") });
    const reopened = await changeArticleStatus(db, ids.admin, { id: a.id, to: "RASCUNHO" });
    expect(reopened).toMatchObject({ status: "RASCUNHO", archivedAt: null });
    expect(reopened.publishedAt).not.toBeNull();
    expect(await versions(a.id)).toHaveLength(1);
    expect(await db.kbArticle.count()).toBe(1);
  });

  it("transições fora do fluxo e sem permissão são recusadas", async () => {
    const a = await createArticle(db, ids.tech, input());
    await failsWith(changeArticleStatus(db, ids.tech, { id: a.id, to: "PUBLICADO" }), "SEM_PERMISSAO");
    await failsWith(changeArticleStatus(db, ids.tech, { id: a.id, to: "ARQUIVADO" }), "SEM_PERMISSAO");
    await failsWith(changeArticleStatus(db, ids.other, { id: a.id, to: "EM_REVISAO" }), "SEM_PERMISSAO");
    await failsWith(changeArticleStatus(db, ids.requester, { id: a.id, to: "EM_REVISAO" }), "SEM_PERMISSAO");
    await failsWith(changeArticleStatus(db, ids.admin, { id: a.id, to: "RASCUNHO" }), "TRANSICAO_INVALIDA");
    await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
    await failsWith(changeArticleStatus(db, ids.admin, { id: a.id, to: "RASCUNHO" }), "TRANSICAO_INVALIDA");
    await failsWith(changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" }), "TRANSICAO_INVALIDA");
  });

  it("o autor devolve o próprio artigo em revisão para rascunho", async () => {
    const a = await createArticle(db, ids.tech, input());
    await changeArticleStatus(db, ids.tech, { id: a.id, to: "EM_REVISAO" });
    expect((await changeArticleStatus(db, ids.tech, { id: a.id, to: "RASCUNHO" })).status).toBe("RASCUNHO");
    await changeArticleStatus(db, ids.tech, { id: a.id, to: "EM_REVISAO" });
    await failsWith(changeArticleStatus(db, ids.other, { id: a.id, to: "RASCUNHO" }), "SEM_PERMISSAO");
  });
});

describe("categorias, tipos e tags", () => {
  it("só o administrador cadastra e edita; nome não repete (sem diferenciar maiúsculas)", async () => {
    const c = await createCategory(db, ids.admin, { name: "Segurança", description: "Antivírus", sortOrder: "3" });
    expect(c).toMatchObject({ name: "Segurança", description: "Antivírus", sortOrder: 3, active: false });
    await failsWith(createCategory(db, ids.tech, { name: "Outra" }), "SEM_PERMISSAO");
    await failsWith(createCategory(db, ids.admin, { name: "segurança" }), "DUPLICADO", "name");
    await failsWith(updateCategory(db, ids.admin, { id: c.id, name: "impressoras" }), "DUPLICADO", "name");
    expect((await updateCategory(db, ids.admin, { id: c.id, name: "Segurança TI", active: "on" })).active).toBe(true);
    await failsWith(updateCategory(db, ids.admin, { id: 99999, name: "Qualquer" }), "NAO_ENCONTRADO");

    const t = await createType(db, ids.admin, { name: "Checklist", active: "on" });
    await failsWith(createType(db, ids.admin, { name: "tutorial" }), "DUPLICADO", "name");
    expect((await updateType(db, ids.admin, { id: t.id, name: "Checklist técnico", active: "on" })).name).toBe("Checklist técnico");
  });

  it("categoria desativada continua nos artigos que já a usam", async () => {
    const a = await createArticle(db, ids.tech, input());
    await updateCategory(db, ids.admin, { id: ids.category, name: "Impressoras" });
    const edited = await updateArticle(db, ids.tech, { ...input({ title: "Título atualizado do artigo" }), id: a.id });
    expect(edited.categoryId).toBe(ids.category);
  });

  it("renomear a tag mantém a forma única e impede duplicar outra", async () => {
    const a = await createArticle(db, ids.tech, input({ tags: "wifi, vpn" }));
    const wifi = await db.kbTag.findUniqueOrThrow({ where: { name: "wifi" } });
    const renamed = await updateTag(db, ids.admin, { id: wifi.id, displayName: "Wi-Fi", active: "on" });
    expect(renamed).toMatchObject({ name: "wi-fi", displayName: "Wi-Fi" });
    expect(await tagNames(a.id)).toEqual(["vpn", "wi-fi"]);
    await failsWith(updateTag(db, ids.admin, { id: wifi.id, displayName: "VPN", active: "on" }), "DUPLICADO", "displayName");
    await failsWith(updateTag(db, ids.tech, { id: wifi.id, displayName: "X Y", active: "on" }), "SEM_PERMISSAO");
  });
});
