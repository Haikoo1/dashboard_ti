// A trava contra o banco de TESTES de verdade (consulta real, também dentro de transação).
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { assertVaultAllowed, resolveVaultEnvironment } from "@/modules/access/domain/identity-trust";
import { createPrismaClient } from "@/lib/db";
import { createTestDb } from "../helpers/scenario";

const db = createTestDb();
const KEYS = { ACESSOS_CHAVE_TESTE: Buffer.alloc(32, 7).toString("base64") };
afterAll(() => db.$disconnect());
afterEach(() => vi.unstubAllEnvs());

describe("ambiente do cofre no banco real de verdade", () => {
  it("current_database() funciona com o adaptador e reconhece o banco de testes", async () => {
    expect(await resolveVaultEnvironment(db)).toBe("test");
  });

  it("funciona dentro de uma transação (cliente tx)", async () => {
    const result = await db.$transaction(async (tx) => (await assertVaultAllowed(tx, KEYS)).environment);
    expect(result).toBe("test");
  });

  it("um banco que não é de teste (demonstração) não é reconhecido como teste (falha fechado)", async () => {
    vi.stubEnv("APP_DATA_MODE", "real"); // o .env pode estar em modo demo
    const demoUrl = process.env.DEMO_DATABASE_URL;
    if (!demoUrl) return;
    const real = createPrismaClient(demoUrl);
    try {
      expect(await resolveVaultEnvironment(real)).toBe("real");
      await expect(assertVaultAllowed(real, KEYS)).rejects.toThrow(/entrar no sistema/);
    } finally {
      await real.$disconnect();
    }
  });
});
