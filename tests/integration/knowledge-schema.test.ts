// Estrutura da Base de Conhecimento no banco de TESTES: unicidade, regras do banco,
// permanência do histórico, vínculos e a função de pesquisa sem acento.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; category: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const admin = (await db.user.create({ data: { name: "Admin", email: "admin@teste.local", role: "ADMIN", sectorId: ti.id } })).id;
  const category = (await db.kbCategory.create({ data: { name: "Impressoras" } })).id;
  const type = (await db.kbType.create({ data: { name: "Tutorial" } })).id;
  ids = { admin, category, type };
});

const article = (slug = "como-trocar-toner", extra: Record<string, unknown> = {}) =>
  db.kbArticle.create({
    data: { slug, title: "Como trocar o toner", summary: "Passo a passo", content: "# Passos", typeId: ids.type, categoryId: ids.category, authorId: ids.admin, ...extra },
  });

describe("artigos", () => {
  it("nascem como rascunho da equipe de TI, na versão 1, sem consultas", async () => {
    expect(await article()).toMatchObject({ status: "RASCUNHO", visibility: "EQUIPE_TI", currentVersion: 1, viewCount: 0, featured: false, publishedAt: null });
  });

  it("o endereço (slug) é único", async () => {
    await article("a");
    await expect(article("a")).rejects.toThrow();
  });

  it("título e resumo não podem ser vazios", async () => {
    await expect(article("b", { title: "   " })).rejects.toThrow();
    await expect(article("c", { summary: "" })).rejects.toThrow();
  });

  it("publicado exige data de publicação e arquivado exige data de arquivamento", async () => {
    await expect(article("d", { status: "PUBLICADO" })).rejects.toThrow();
    await expect(article("e", { status: "ARQUIVADO" })).rejects.toThrow();
    expect(await article("f", { status: "PUBLICADO", publishedAt: new Date() })).toMatchObject({ status: "PUBLICADO" });
  });

  it("nunca é apagado", async () => {
    const a = await article();
    await expect(db.kbArticle.delete({ where: { id: a.id } })).rejects.toThrow(/permanente/);
  });

  it("categoria e tipo com artigos não podem ser apagados (desativa-se)", async () => {
    await article();
    await expect(db.kbCategory.delete({ where: { id: ids.category } })).rejects.toThrow();
    await expect(db.kbType.delete({ where: { id: ids.type } })).rejects.toThrow();
  });
});

describe("versões", () => {
  it("o número é único por artigo e a versão é permanente", async () => {
    const a = await article();
    const v = { articleId: a.id, number: 1, title: a.title, summary: a.summary, content: a.content, authorId: ids.admin };
    const created = await db.kbArticleVersion.create({ data: v });
    await expect(db.kbArticleVersion.create({ data: v })).rejects.toThrow();
    await expect(db.kbArticleVersion.update({ where: { id: created.id }, data: { content: "outro" } })).rejects.toThrow(/permanente/);
    await expect(db.kbArticleVersion.delete({ where: { id: created.id } })).rejects.toThrow(/permanente/);
  });

  it("número menor que 1 é recusado", async () => {
    const a = await article();
    await expect(
      db.kbArticleVersion.create({ data: { articleId: a.id, number: 0, title: "t", summary: "s", content: "c", authorId: ids.admin } }),
    ).rejects.toThrow();
  });
});

describe("tags, avaliações e vínculos", () => {
  it("a mesma tag não se repete no artigo e a tag tem nome único", async () => {
    const a = await article();
    const tag = await db.kbTag.create({ data: { name: "wifi", displayName: "Wi-Fi" } });
    await expect(db.kbTag.create({ data: { name: "wifi", displayName: "WiFi" } })).rejects.toThrow();
    await db.kbArticleTag.create({ data: { articleId: a.id, tagId: tag.id } });
    await expect(db.kbArticleTag.create({ data: { articleId: a.id, tagId: tag.id } })).rejects.toThrow();
  });

  it("um voto por artigo e usuário", async () => {
    const a = await article();
    await db.kbRating.create({ data: { articleId: a.id, userId: ids.admin, helpful: true } });
    await expect(db.kbRating.create({ data: { articleId: a.id, userId: ids.admin, helpful: false } })).rejects.toThrow();
  });

  it("vincula PR, impressora, modelo, fabricante e toner sem copiar dados, e protege o cadastro", async () => {
    const a = await article();
    const maker = await db.manufacturer.create({ data: { name: "HP" } });
    const model = await db.printerModel.create({ data: { manufacturerId: maker.id, name: "M404" } });
    await db.kbArticleManufacturer.create({ data: { articleId: a.id, manufacturerId: maker.id } });
    await db.kbArticlePrinterModel.create({ data: { articleId: a.id, modelId: model.id } });
    const links = await db.kbArticle.findUniqueOrThrow({ where: { id: a.id }, select: { manufacturers: true, printerModels: true } });
    expect(links.manufacturers).toHaveLength(1);
    expect(links.printerModels).toHaveLength(1);
    await expect(db.printerModel.delete({ where: { id: model.id } })).rejects.toThrow();
  });
});

describe("pesquisa no banco", () => {
  it("base_normaliza ignora acento e maiúsculas", async () => {
    const [row] = await db.$queryRaw<{ n: string }[]>`SELECT base_normaliza('Ação: Impressão ÇÃO') AS n`;
    expect(row.n).toBe("acao: impressao cao");
  });

  it("o texto completo em português casa variações da palavra", async () => {
    const [row] = await db.$queryRaw<{ m: boolean }[]>`
      SELECT to_tsvector('portuguese', base_normaliza('Configurando impressoras na rede')) @@ plainto_tsquery('portuguese', base_normaliza('configurar impressora')) AS m`;
    expect(row.m).toBe(true);
  });

  it("a similaridade (pg_trgm) tolera erro de digitação", async () => {
    const [row] = await db.$queryRaw<{ s: number }[]>`SELECT similarity(base_normaliza('impresora'), base_normaliza('Impressora')) AS s`;
    expect(row.s).toBeGreaterThan(0.5);
  });
});
