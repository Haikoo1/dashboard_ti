// Conferência de integridade da Base e isolamento dos três bancos.
import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db";
import { checkKnowledgeIntegrity } from "@/modules/knowledge/queries/integrity";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { assertTestDatabaseUrl } from "../global-setup";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; ana: number; cat: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    ana: await user("Ana", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
  };
});

const base = { summary: "Resumo do artigo.", typeId: 0, categoryId: 0, visibility: "TODOS" as const };
async function published(title = "Artigo de teste") {
  const a = await createArticle(db, ids.tech, { ...base, typeId: ids.type, categoryId: ids.cat, title, content: "texto" });
  return changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
}

describe("integridade da Base", () => {
  it("banco vazio e cenário normal passam", async () => {
    expect(await checkKnowledgeIntegrity(db)).toMatchObject({ installed: true, articles: 0, problems: [] });
    const a = await published();
    await updateArticle(db, ids.admin, { ...base, typeId: ids.type, categoryId: ids.cat, id: a.id, title: "Artigo de teste", content: "texto novo" });
    // Avaliações antigas continuam no banco e na conferência (a tela de avaliar saiu).
    await db.kbRating.create({ data: { articleId: a.id, userId: ids.ana, helpful: true } });
    await createArticle(db, ids.tech, { ...base, typeId: ids.type, categoryId: ids.cat, title: "Rascunho solto", content: "x" });
    const report = await checkKnowledgeIntegrity(db);
    expect(report).toMatchObject({ articles: 2, versions: 2, ratings: 1, suggestions: 0, problems: [] });
  });

  it("acusa texto do artigo diferente da última versão", async () => {
    const a = await published();
    await db.kbArticle.update({ where: { id: a.id }, data: { content: "alterado por fora" } });
    const report = await checkKnowledgeIntegrity(db);
    expect(report.problems).toHaveLength(1);
    expect(report.problems[0].problems.join(" ")).toContain("não confere com a última versão");
  });

  it("acusa versão atual que não existe", async () => {
    const a = await published();
    await db.kbArticle.update({ where: { id: a.id }, data: { currentVersion: 5 } });
    const report = await checkKnowledgeIntegrity(db);
    expect(report.problems[0].problems.join(" ")).toContain("versão atual 5");
  });
});

describe("isolamento dos bancos", () => {
  it("os três endereços apontam para bancos diferentes e o de testes termina em _test", () => {
    const name = (url?: string) => (url ? new URL(url).pathname.replace(/^\//, "") : null);
    const real = name(process.env.DATABASE_URL);
    const demo = name(process.env.DEMO_DATABASE_URL);
    const test = name(process.env.TEST_DATABASE_URL);
    expect(test?.endsWith("_test")).toBe(true);
    expect(test).not.toBe(real);
    expect(test).not.toBe(demo);
    if (real && demo) expect(real).not.toBe(demo);
  });

  it("o cliente de testes usa o banco _test", async () => {
    const [row] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    expect(row.name.endsWith("_test")).toBe(true);
  });

  it("recusa endereço que não seja de testes", () => {
    const saved = process.env.TEST_DATABASE_URL;
    try {
      process.env.TEST_DATABASE_URL = "postgresql://u:p@localhost:5433/gestao_ti?schema=public";
      expect(() => assertTestDatabaseUrl()).toThrow(/não é um banco de testes/);
    } finally {
      process.env.TEST_DATABASE_URL = saved;
    }
  });

  it("gravar no banco de testes não muda os bancos real e de demonstração", async () => {
    const counts = async (url?: string) => {
      if (!url) return null;
      const other = createPrismaClient(url);
      try {
        const [installed] = await other.$queryRaw<{ found: string | null }[]>`SELECT to_regclass('public.base_artigos')::text AS found`;
        if (!installed?.found) return null;
        return await Promise.all([other.kbArticle.count(), other.kbRating.count(), other.kbArticleVersion.count()]);
      } finally {
        await other.$disconnect();
      }
    };
    const before = [await counts(process.env.DATABASE_URL), await counts(process.env.DEMO_DATABASE_URL)];
    const a = await published("Artigo isolamento");
    await db.kbRating.create({ data: { articleId: a.id, userId: ids.ana, helpful: false, reason: "teste" } });
    const after = [await counts(process.env.DATABASE_URL), await counts(process.env.DEMO_DATABASE_URL)];
    expect(after).toEqual(before);
  });
});
