// Artigos fictícios do banco de demonstração, gerados pelos services, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedDemoKnowledge } from "../../prisma/seed-demo-knowledge";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  await db.user.create({ data: { name: "Admin", email: "admin@teste.local", role: "ADMIN", sectorId: ti.id } });
  await db.user.create({ data: { name: "Tec 1", email: "t1@teste.local", role: "TECNICO", sectorId: ti.id } });
  await db.user.create({ data: { name: "Tec 2", email: "t2@teste.local", role: "TECNICO", sectorId: ti.id } });
  for (const name of ["Tutorial", "Solução de problema", "Guia de configuração", "Procedimento operacional", "Documentação técnica", "FAQ"]) {
    await db.kbType.create({ data: { name } });
  }
  for (const name of ["Toners e suprimentos", "Impressoras", "Redes e Internet", "Acessos", "Procedimentos gerais", "Sistemas internos", "Servidores"]) {
    await db.kbCategory.create({ data: { name } });
  }
});

describe("seedDemoKnowledge", () => {
  it("cria um artigo de cada situação, com versões e tags, e não repete", async () => {
    expect(await seedDemoKnowledge(db)).toBe(7);
    const byStatus = await db.kbArticle.groupBy({ by: ["status"], _count: true });
    expect(Object.fromEntries(byStatus.map((s) => [s.status, s._count]))).toEqual({ PUBLICADO: 4, EM_REVISAO: 1, RASCUNHO: 1, ARQUIVADO: 1 });

    const toner = await db.kbArticle.findFirstOrThrow({ where: { slug: "como-trocar-o-toner-de-uma-impressora-a-laser" }, include: { versions: { orderBy: { number: "asc" } } } });
    expect(toner).toMatchObject({ currentVersion: 2, featured: true, viewCount: 128 });
    expect(toner.versions.map((v) => v.number)).toEqual([1, 2]);
    expect(await db.kbTag.count()).toBeGreaterThan(8);
    const bySuggestion = await db.kbSuggestion.groupBy({ by: ["status"], _count: true });
    expect(Object.fromEntries(bySuggestion.map((s) => [s.status, s._count]))).toEqual({ PENDENTE: 1, RECUSADA: 1 });
    expect(await seedDemoKnowledge(db)).toBe(0);
  });
});
