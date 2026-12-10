// Cofre FICTÍCIO do banco de demonstração (seed) e conferência de integridade (db:check), contra o
// banco de TESTES. Só dados fictícios; a chave é de teste.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedDemoAccess } from "../../prisma/seed-demo-access";
import { readFileSync } from "node:fs";
import { archiveAccess, createAccess, reactivateAccess } from "@/modules/access/service/access-service";
import { CIPHER_FORMAT_SQL, checkAccessIntegrity } from "@/modules/access/service/integrity";
import { CIPHER_FORMAT } from "@/modules/access/service/internal/secret-store";
import { clearAccessSecret, setAccessSecret } from "@/modules/access/service/secret-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.$disconnect();
});
const KEY = Buffer.alloc(32, 77).toString("base64");

beforeAll(() => vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  await db.user.create({ data: { name: "Admin", email: "admin@teste.local", role: "ADMIN", sectorId: ti.id } });
  for (const n of [1, 2, 3]) await db.user.create({ data: { name: `Tec ${n}`, email: `t${n}@teste.local`, role: "TECNICO", sectorId: ti.id } });
});

const PLAIN = /Demo-Ficticia/;

/** Mexe no banco SEM os gatilhos e sem a CHECK de formato, confere e desfaz tudo (rollback). */
async function corrupt(sql: string[]): Promise<Awaited<ReturnType<typeof checkAccessIntegrity>>> {
  const sentinel = new Error("rollback");
  let report!: Awaited<ReturnType<typeof checkAccessIntegrity>>;
  await db
    .$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL session_replication_role = replica");
      await tx.$executeRawUnsafe('ALTER TABLE "acesso_segredos" DROP CONSTRAINT "acesso_segredos_formato_chk"');
      for (const statement of sql) await tx.$executeRawUnsafe(statement);
      report = await checkAccessIntegrity(tx as unknown as typeof db);
      throw sentinel;
    })
    .catch((e: unknown) => {
      if (e !== sentinel) throw e;
    });
  return report;
}

describe("seedDemoAccess", () => {
  it("cria categorias, acessos, senhas cifradas e histórico; não repete", async () => {
    expect(await seedDemoAccess(db)).toBe(8);
    expect(await db.accessCategory.count()).toBe(5);
    const byStatus = await db.access.groupBy({ by: ["status"], _count: true });
    expect(Object.fromEntries(byStatus.map((s) => [s.status, s._count]))).toEqual({ ATIVO: 7, ARQUIVADO: 1 });
    expect(await db.access.count({ where: { visibility: "SOMENTE_ADMIN" } })).toBe(2);
    expect(await db.accessSecret.count()).toBe(7);
    const types = await db.accessEvent.groupBy({ by: ["type"], _count: true });
    const count = Object.fromEntries(types.map((t) => [t.type, t._count]));
    expect(count).toMatchObject({ CRIADO: 8, SENHA_DEFINIDA: 7, SENHA_ALTERADA: 1, EDITADO: 1, ARQUIVADO: 1, ACESSO_NEGADO: 1 });
    expect(count.SENHA_REVELADA).toBeGreaterThan(0);
    expect(count.SENHA_COPIADA).toBe(1);
    expect(count.CONSULTADO).toBeGreaterThan(3);
    expect(await seedDemoAccess(db)).toBe(0);
  });

  it("as senhas fictícias só existem cifradas: nem tabela de acessos nem eventos as contêm", async () => {
    await seedDemoAccess(db);
    const rows = await db.$queryRaw<{ cipher: string }[]>`SELECT senha_cifrada AS cipher FROM acesso_segredos`;
    expect(rows).toHaveLength(7);
    for (const r of rows) expect(r.cipher).not.toMatch(PLAIN);
    expect(JSON.stringify([await db.access.findMany(), await db.accessEvent.findMany()])).not.toMatch(PLAIN);
  });

  it("sem a chave do ambiente: cria os acessos SEM senha, avisa e continua", async () => {
    vi.stubEnv("ACESSOS_CHAVE_TESTE", "");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    expect(await seedDemoAccess(db)).toBe(8);
    expect(await db.accessSecret.count()).toBe(0);
    expect(await db.accessEvent.count({ where: { type: { in: ["SENHA_DEFINIDA", "SENHA_REVELADA", "SENHA_COPIADA"] } } })).toBe(0);
    expect(log.mock.calls.flat().join(" ")).toContain("SEM senha");
    log.mockRestore();
    expect((await checkAccessIntegrity(db)).problems).toEqual([]);
  });
});

it("seed com o cofre bloqueado pelo ambiente (banco sem login confiável): cria sem senha e diz o motivo", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("VITEST", "");
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  expect(await seedDemoAccess(db)).toBe(8);
  const said = log.mock.calls.flat().join(" ");
  log.mockRestore();
  expect(said).toContain("SEM senha");
  expect(said).toMatch(/([A-Z_]+)/);
  expect(await db.accessSecret.count()).toBe(0);
});

describe("checkAccessIntegrity", () => {
  it("banco do cofre vazio e o fictício completo passam, com os números certos", async () => {
    expect(await checkAccessIntegrity(db)).toMatchObject({ installed: true, accesses: 0, secrets: 0, events: 0, keyIds: [], problems: [] });
    await seedDemoAccess(db);
    const report = await checkAccessIntegrity(db);
    expect(report.problems).toEqual([]);
    expect(report).toMatchObject({ installed: true, accesses: 8, secrets: 7 });
    expect(report.keyIds).toHaveLength(1);
    expect(report.keyIds[0]).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(report)).not.toMatch(PLAIN);
  });

  it("acusa cifrado fora do formato (texto puro) sem mostrar o valor", async () => {
    await seedDemoAccess(db);
    const report = await corrupt([`UPDATE "acesso_segredos" SET "senha_cifrada" = 'Demo-Ficticia-VAZADA' WHERE "acesso_id" = 1`]);
    expect(report.problems.map((p) => p.problems).flat()).toContain("a senha guardada não está no formato cifrado esperado");
    expect(JSON.stringify(report)).not.toContain("VAZADA");
  });

  it("acusa senha sem histórico, histórico sem senha e arquivamento que não confere", async () => {
    await seedDemoAccess(db);
    const report = await corrupt([
      `DELETE FROM "acesso_segredos" WHERE "acesso_id" = 2`,
      `UPDATE "acessos" SET "status" = 'ARQUIVADO', "arquivado_em" = now(), "arquivado_por_id" = 1 WHERE "id" = 3`,
      `INSERT INTO "acessos" ("nome", "categoria_id", "criado_por_id", "atualizado_por_id", "atualizado_em") VALUES ('Sem criação', 1, 1, 1, now())`,
    ]);
    const all = report.problems.map((p) => `${p.name}: ${p.problems.join("|")}`).join("\n");
    expect(all).toContain("#2: o histórico diz que há senha guardada, mas não há");
    expect(all).toContain("#3: a situação não confere com o histórico de arquivamento");
    expect(all).toMatch(/0 eventos de criação/);
  });

  it("acusa evento sem acesso ou sem autor (menos a negação)", async () => {
    await seedDemoAccess(db);
    // Os CHECKs do banco já barrariam isto; sem eles, prova-se que a conferência enxerga sozinha.
    const report = await corrupt([
      'ALTER TABLE "acesso_eventos" DROP CONSTRAINT "acesso_eventos_negado_chk"',
      `INSERT INTO "acesso_eventos" ("tipo", "criado_em") VALUES ('CONSULTADO', now())`,
    ]);
    expect(report.problems.find((p) => p.name === "eventos")?.problems[0]).toContain("sem acesso ou sem autor");
  });
});

describe("histórico de senha e arquivamento", () => {
  it("guardar, apagar, guardar de novo, arquivar e reativar: tudo confere", async () => {
    const admin = (await db.user.findFirstOrThrow({ where: { role: "ADMIN" } })).id;
    const category = (await db.accessCategory.create({ data: { name: "Servidores" } })).id;
    const a = await createAccess(db, admin, { name: "Ciclo", categoryId: category }, { secret: "Demo-Ficticia-C1" });
    await clearAccessSecret(db, admin, { id: a.id });
    expect((await checkAccessIntegrity(db)).problems).toEqual([]);
    expect((await checkAccessIntegrity(db)).secrets).toBe(0);
    await setAccessSecret(db, admin, { id: a.id, secret: "Demo-Ficticia-C2" });
    const archived = await archiveAccess(db, admin, { id: a.id });
    await reactivateAccess(db, admin, { id: archived.id });
    const report = await checkAccessIntegrity(db);
    expect(report.problems).toEqual([]);
    expect(report.secrets).toBe(1);
  });

  it("apagar a senha de um acesso já arquivado é permitido e não é acusado", async () => {
    const admin = (await db.user.findFirstOrThrow({ where: { role: "ADMIN" } })).id;
    const category = (await db.accessCategory.create({ data: { name: "Servidores" } })).id;
    const a = await createAccess(db, admin, { name: "Arquivado com senha", categoryId: category }, { secret: "Demo-Ficticia-A1" });
    await archiveAccess(db, admin, { id: a.id });
    await clearAccessSecret(db, admin, { id: a.id });
    const report = await checkAccessIntegrity(db);
    expect(report.problems).toEqual([]);
    expect(report.secrets).toBe(0);
  });

  it("acusa histórico impossível e arquivamento sem coerência", async () => {
    await seedDemoAccess(db);
    const report = await corrupt([
      'ALTER TABLE "acessos" DROP CONSTRAINT "acessos_arquivamento_chk"',
      `INSERT INTO "acesso_eventos" ("acesso_id", "usuario_id", "tipo") VALUES (1, 1, 'CRIADO'), (4, 1, 'REATIVADO'), (4, 1, 'SENHA_ALTERADA'), (5, 1, 'SENHA_DEFINIDA')`,
      `UPDATE "acessos" SET "arquivado_em" = now() WHERE "id" = 6`,
    ]);
    const all = report.problems.map((p) => `${p.name}: ${p.problems.join("|")}`).join("; ");
    expect(all).toContain("#1: 2 eventos de criação");
    expect(all).toContain("reativado sem estar arquivado");
    expect(all).toContain("senha guardada onde já havia senha");
    expect(all).toContain("#6: tem dados de arquivamento mas não está arquivado");
  });

  it("o id da chave só é lido de linha no formato certo: texto puro com ':' não vaza para o relatório", async () => {
    await seedDemoAccess(db);
    const report = await corrupt([`UPDATE "acesso_segredos" SET "senha_cifrada" = 'a:Demo-Ficticia-VAZADA:b' WHERE "acesso_id" = 1`]);
    expect(report.problems.length).toBeGreaterThan(0);
    expect(JSON.stringify(report)).not.toContain("VAZADA");
    expect(report.keyIds).toHaveLength(1);
  });
});

it("aponta endereço com token guardado antes da regra, sem repetir o endereço no relatório", async () => {
  await seedDemoAccess(db);
  await db.access.update({ where: { id: 1 }, data: { url: "https://velho.demo.example/?token=Demo-Ficticia-NA-URL" } });
  const report = await checkAccessIntegrity(db);
  expect(report.problems).toEqual([{ name: "#1", problems: [expect.stringContaining("o endereço não passa")] }]);
  expect(JSON.stringify(report)).not.toContain("NA-URL");
});

describe("travas do arquivo de conferência", () => {
  it("o formato do cifrado é o mesmo no db:check, no service e na migration", () => {
    expect(CIPHER_FORMAT.source).toBe(CIPHER_FORMAT_SQL);
    const migration = readFileSync("prisma/migrations/20261209120000_acessos/migration.sql", "utf8");
    expect(migration).toContain(CIPHER_FORMAT_SQL);
  });

  it("integrity.ts só consulta a coluna do cifrado de três jeitos: formato, id da chave (de linha válida) e acesso_id", () => {
    const code = readFileSync("src/modules/access/service/integrity.ts", "utf8")
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/*"));
    const touching = code.filter((line) => /senha_cifrada|acesso_segredos/.test(line)).map((l) => l.trim());
    expect(touching).toEqual([
      "const malformed = await db.$queryRaw<{ id: number }[]>`SELECT acesso_id AS id FROM acesso_segredos WHERE senha_cifrada !~ ${CIPHER_FORMAT_SQL}`;",
      "const keys = await db.$queryRaw<{ keyId: string }[]>`SELECT DISTINCT split_part(senha_cifrada, ':', 2) AS \"keyId\" FROM acesso_segredos WHERE senha_cifrada ~ ${CIPHER_FORMAT_SQL} ORDER BY 1`;",
      "const orphans = (await db.$queryRaw<{ id: number }[]>`SELECT acesso_id AS id FROM acesso_segredos`).filter((s) => !known.has(s.id));",
    ]);
  });
});

it("banco sem a migration do cofre: avisa 'não instalado' e não falha", async () => {
  const fake = { $queryRaw: async () => [{ found: null }] } as unknown as typeof db;
  expect(await checkAccessIntegrity(fake)).toEqual({ installed: false, accesses: 0, secrets: 0, events: 0, keyIds: [], problems: [] });
});
