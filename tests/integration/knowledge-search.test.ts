// Pesquisa, filtros, ordenação, paginação e visibilidade dos artigos, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { articleScope } from "@/modules/knowledge/domain/rules";
import { parseArticleFilters } from "@/modules/knowledge/domain/search";
import { getSearchChoices, searchArticles } from "@/modules/knowledge/queries/search";
import { changeArticleStatus, createArticle } from "@/modules/knowledge/service/article-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

type Ids = { admin: number; tech: number; other: number; requester: number; cat: Record<string, number>; type: Record<string, number> };
let ids: Ids;

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  const cat: Record<string, number> = {};
  for (const name of ["Impressoras", "Redes e Internet", "Acessos"]) cat[name] = (await db.kbCategory.create({ data: { name } })).id;
  const type: Record<string, number> = {};
  for (const name of ["Tutorial", "FAQ"]) type[name] = (await db.kbType.create({ data: { name } })).id;
  ids = { admin: await user("Admin", "ADMIN"), tech: await user("Tecnico", "TECNICO"), other: await user("Outro", "TECNICO"), requester: await user("Ana", "SOLICITANTE"), cat, type };
});

type Spec = { title: string; summary?: string; content?: string; cat?: string; type?: string; tags?: string; keywords?: string; visibility?: "TODOS" | "EQUIPE_TI" | "SOMENTE_ADMIN"; author?: "tech" | "other"; publish?: boolean };

async function add(spec: Spec) {
  const author = ids[spec.author ?? "tech"];
  const a = await createArticle(db, author, {
    title: spec.title,
    summary: spec.summary ?? "Resumo genérico do artigo de teste.",
    content: spec.content ?? "Conteúdo genérico.",
    typeId: ids.type[spec.type ?? "Tutorial"],
    categoryId: ids.cat[spec.cat ?? "Impressoras"],
    visibility: spec.visibility ?? "TODOS",
    tags: spec.tags,
    keywords: spec.keywords,
  });
  if (spec.publish !== false) await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
  return a;
}

const as = (who: keyof Pick<Ids, "admin" | "tech" | "other" | "requester">) => {
  const role = who === "admin" ? "ADMIN" : who === "requester" ? "SOLICITANTE" : "TECNICO";
  return articleScope({ id: ids[who], role, active: true })!;
};
const find = (who: Parameters<typeof as>[0], params: Record<string, string> = {}, pageSize?: number) =>
  searchArticles(db, as(who), parseArticleFilters(params).filters, { pageSize });
const titles = async (...args: Parameters<typeof find>) => (await find(...args)).items.map((i) => i.title);

describe("pesquisa por texto", () => {
  beforeEach(async () => {
    await add({ title: "Como trocar o toner da impressora", summary: "Passo a passo da troca.", tags: "toner, hp" });
    await add({ title: "Configurar a VPN", summary: "Acesso remoto seguro.", content: "Instale o cliente e conecte à impressora de rede? não.", cat: "Redes e Internet", keywords: "acesso remoto, home office" });
    await add({ title: "Reset de senha", summary: "Como redefinir a senha.", cat: "Acessos", type: "FAQ", tags: "senha, domínio" });
  });

  it("ignora acento e maiúsculas e exige todos os termos", async () => {
    expect(await titles("admin", { busca: "DOMÍNIO" })).toEqual(["Reset de senha"]);
    expect(await titles("admin", { busca: "inexistente" })).toEqual([]);
    expect(await titles("admin", { busca: "DOMINIO" })).toEqual(["Reset de senha"]);
    expect(await titles("admin", { busca: "trocar toner" })).toEqual(["Como trocar o toner da impressora"]);
    expect(await titles("admin", { busca: "trocar vpn" })).toEqual([]);
  });

  it("encontra por título, resumo, conteúdo, categoria, tag e palavra-chave", async () => {
    expect(await titles("admin", { busca: "passo" })).toEqual(["Como trocar o toner da impressora"]);
    expect(await titles("admin", { busca: "cliente" })).toEqual(["Configurar a VPN"]);
    expect(await titles("admin", { busca: "internet" })).toEqual(["Configurar a VPN"]);
    expect(await titles("admin", { busca: "hp" })).toEqual(["Como trocar o toner da impressora"]);
    expect(await titles("admin", { busca: "home office" })).toEqual(["Configurar a VPN"]);
  });

  it("casa variações da palavra e tolera erro de digitação no título", async () => {
    expect(await titles("admin", { busca: "configurando" })).toEqual(["Configurar a VPN"]);
    expect(await titles("admin", { busca: "impresora" })).toContain("Como trocar o toner da impressora");
  });

  it("caracteres especiais não quebram a pesquisa", async () => {
    for (const busca of ["%", "_", "'; DROP TABLE x;--", "wi-fi", "???", "a & b | c", "\\"]) {
      await expect(find("admin", { busca })).resolves.toMatchObject({ total: expect.any(Number) });
    }
  });

  it("a relevância põe o título na frente do conteúdo", async () => {
    await add({ title: "Guia geral de rede", content: "Fala de impressora no meio do texto." });
    const result = await titles("admin", { busca: "impressora" });
    expect(result[0]).toBe("Como trocar o toner da impressora");
    expect(result).toContain("Guia geral de rede");
  });
});

describe("filtros e ordenação", () => {
  beforeEach(async () => {
    const a = await add({ title: "Alfa tutorial", tags: "um, dois" });
    await add({ title: "Beta faq", type: "FAQ", cat: "Redes e Internet", tags: "dois", author: "other" });
    await add({ title: "Gama tutorial", cat: "Acessos", tags: "tres" });
    await db.kbArticle.update({ where: { id: a.id }, data: { viewCount: 50 } });
  });

  it("filtra por categoria, tipo, tag e autor", async () => {
    expect(await titles("admin", { categoria: String(ids.cat["Redes e Internet"]) })).toEqual(["Beta faq"]);
    expect(await titles("admin", { tipo: String(ids.type.FAQ) })).toEqual(["Beta faq"]);
    expect((await titles("admin", { tag: "Dois", ordem: "titulo" }))).toEqual(["Alfa tutorial", "Beta faq"]);
    expect(await titles("admin", { autor: String(ids.other) })).toEqual(["Beta faq"]);
    expect(await titles("admin", { categoria: String(ids.cat.Acessos), tipo: String(ids.type.FAQ) })).toEqual([]);
  });

  it("filtra por período de atualização", async () => {
    expect((await find("admin", { atualizado_de: "2099-01-01" })).total).toBe(0);
    expect((await find("admin", { atualizado_ate: "2099-01-01" })).total).toBe(3);
    expect((await find("admin", { atualizado_de: "2000-01-01", atualizado_ate: "2000-12-31" })).total).toBe(0);
  });

  it("ordena por título e por consultas", async () => {
    expect(await titles("admin", { ordem: "titulo" })).toEqual(["Alfa tutorial", "Beta faq", "Gama tutorial"]);
    expect((await titles("admin", { ordem: "consultas" }))[0]).toBe("Alfa tutorial");
    expect(await titles("admin", {})).toEqual(["Gama tutorial", "Beta faq", "Alfa tutorial"]);
  });

  it("pagina e volta para a última página quando a pedida passou do fim", async () => {
    const page1 = await find("admin", { ordem: "titulo" }, 2);
    expect(page1).toMatchObject({ total: 3, page: 1, pageCount: 2 });
    expect(page1.items.map((i) => i.title)).toEqual(["Alfa tutorial", "Beta faq"]);
    const beyond = await find("admin", { ordem: "titulo", pagina: "9" }, 2);
    expect(beyond).toMatchObject({ page: 2, pageCount: 2 });
    expect(beyond.items.map((i) => i.title)).toEqual(["Gama tutorial"]);
  });

  it("devolve tags, categoria, tipo e autor de cada resultado", async () => {
    const [alfa] = (await find("admin", { busca: "alfa" })).items;
    expect(alfa).toMatchObject({ categoryName: "Impressoras", typeName: "Tutorial", authorName: "Tecnico", tags: ["dois", "um"], viewCount: 50 });
  });

  it("as opções de filtro trazem só tags em uso e autores de artigos", async () => {
    const choices = await getSearchChoices(db, as("admin"));
    expect(choices.tags.map((t) => t.name)).toEqual(["dois", "tres", "um"]);
    expect(choices.authors.map((a) => a.name)).toEqual(["Outro", "Tecnico"]);
  });
});

describe("visibilidade", () => {
  it("as opções de filtro não revelam tags nem autores de artigos que o usuário não vê", async () => {
    await add({ title: "Aberto", tags: "publica", visibility: "TODOS" });
    await add({ title: "Interno", tags: "secreta", visibility: "SOMENTE_ADMIN", author: "other" });
    await add({ title: "Rascunho", tags: "rascunho-tag", publish: false, author: "other" });
    expect((await getSearchChoices(db, as("requester"))).tags.map((x) => x.name)).toEqual(["publica"]);
    expect((await getSearchChoices(db, as("requester"))).authors.map((x) => x.name)).toEqual(["Tecnico"]);
    expect((await getSearchChoices(db, as("tech"))).tags.map((x) => x.name)).toEqual(["publica"]);
    expect((await getSearchChoices(db, as("admin"))).tags.map((x) => x.name)).toEqual(["publica", "rascunho-tag", "secreta"]);
  });

  beforeEach(async () => {
    await add({ title: "Publicado para todos", visibility: "TODOS" });
    await add({ title: "Publicado para a equipe", visibility: "EQUIPE_TI" });
    await add({ title: "Publicado só admin", visibility: "SOMENTE_ADMIN" });
    await add({ title: "Rascunho do técnico", publish: false });
    await add({ title: "Rascunho do outro", publish: false, author: "other" });
    const archived = await add({ title: "Arquivado do técnico" });
    await changeArticleStatus(db, ids.admin, { id: archived.id, to: "ARQUIVADO" });
  });

  it("solicitante vê só publicados para todos", async () => {
    expect(await titles("requester")).toEqual(["Publicado para todos"]);
    expect(await titles("requester", { status: "RASCUNHO" })).toEqual([]);
    expect(await titles("requester", { busca: "equipe" })).toEqual([]);
  });

  it("técnico vê publicados da equipe e os próprios rascunhos, nunca o de outro nem o arquivado", async () => {
    expect((await titles("tech", { ordem: "titulo" }))).toEqual(["Publicado para a equipe", "Publicado para todos"]);
    expect(await titles("tech", { status: "RASCUNHO" })).toEqual(["Rascunho do técnico"]);
    expect(await titles("tech", { status: "ARQUIVADO" })).toEqual([]);
    expect(await titles("other", { status: "RASCUNHO" })).toEqual(["Rascunho do outro"]);
  });

  it("administrador vê tudo, filtrando pelo status", async () => {
    expect((await find("admin")).total).toBe(3);
    expect(await titles("admin", { status: "RASCUNHO", ordem: "titulo" })).toEqual(["Rascunho do outro", "Rascunho do técnico"]);
    expect(await titles("admin", { status: "ARQUIVADO" })).toEqual(["Arquivado do técnico"]);
  });

  it("a pesquisa respeita a visibilidade mesmo quando o texto casa", async () => {
    expect(await titles("requester", { busca: "publicado" })).toEqual(["Publicado para todos"]);
    expect((await find("admin", { busca: "publicado" })).total).toBe(3);
  });
});
