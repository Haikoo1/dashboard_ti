import { afterEach, describe, expect, it, vi } from "vitest";
import { VaultError, encryptSecret, decryptSecret } from "./crypto";
import { assertVaultAllowed, environmentFromSignals, isIdentityTrusted, resolveVaultEnvironment, secretsPolicy } from "./identity-trust";

afterEach(() => vi.unstubAllEnvs());

const fakeDb = (name: string | null) => ({ $queryRaw: async () => (name === null ? [] : [{ name }]) }) as never;
const failingDb = { $queryRaw: async () => Promise.reject(new Error("banco fora do ar")) } as never;
const KEYS = { ACESSOS_CHAVE_TESTE: Buffer.alloc(32, 7).toString("base64"), ACESSOS_CHAVE_DEMO: Buffer.alloc(32, 9).toString("base64") };
const code = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof VaultError ? e.code : "OUTRO"));
const outsideTests = () => {
  vi.stubEnv("VITEST", "");
  vi.stubEnv("NODE_ENV", "development");
};

describe("identidade confiável", () => {
  it("só é confiável quando a sessão da requisição é válida", async () => {
    expect(await isIdentityTrusted(async () => true)).toBe(true);
    expect(await isIdentityTrusted(async () => false)).toBe(false);
  });
  it("erro ao conferir a sessão fecha o cofre", async () => {
    expect(await isIdentityTrusted(async () => Promise.reject(new Error("sem requisição")))).toBe(false);
  });
  it("fora de uma requisição (testes, scripts) não há sessão e a identidade não é confiável", async () => {
    expect(await isIdentityTrusted()).toBe(false);
  });
});

describe("ambiente: os sinais precisam concordar", () => {
  const sig = (databaseName: string, dataMode: string | undefined, underTest: boolean) => environmentFromSignals({ databaseName, dataMode, underTest });

  it("test: sob teste automatizado e banco _test", () => {
    expect(sig("gestao_ti_test", undefined, true)).toBe("test");
    expect(sig("gestao_ti_test", "real", true)).toBe("test");
  });
  it("demo: APP_DATA_MODE=demo e banco _demo", () => {
    expect(sig("gestao_ti_demo", "demo", false)).toBe("demo");
  });
  it("divergência vira real", () => {
    expect(sig("empresa_test", undefined, false)).toBe("real"); // banco _test fora de teste
    expect(sig("gestao_ti", undefined, true)).toBe("real"); // teste, mas banco real
    expect(sig("gestao_ti_demo", "real", false)).toBe("real"); // banco _demo sem modo demo
    expect(sig("gestao_ti_demo", undefined, false)).toBe("real");
    expect(sig("gestao_ti", "demo", false)).toBe("real"); // modo demo, mas banco real
    expect(sig("cliente_demo", "demo", false)).toBe("demo"); // limitação conhecida: só nome + modo
  });
  it("nomes estranhos são reais", () => {
    for (const name of ["", "gestao_ti", "producao", "gestao_ti_test_backup", "GESTAO_TI_TEST"]) {
      expect(sig(name, "demo", true)).toBe("real");
    }
  });
});

describe("resolver o ambiente no banco em uso", () => {
  it("sob teste, o nome _test vira test e o real continua real", async () => {
    expect(await resolveVaultEnvironment(fakeDb("gestao_ti_test"))).toBe("test"); // o vitest já define VITEST e NODE_ENV=test
    expect(await resolveVaultEnvironment(fakeDb("gestao_ti"))).toBe("real");
  });
  it("fora de teste, um banco _test é tratado como real", async () => {
    outsideTests();
    expect(await resolveVaultEnvironment(fakeDb("gestao_ti_test"))).toBe("real");
  });
  it("em produção, VITEST=true não libera o caminho de teste", async () => {
    vi.stubEnv("VITEST", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(await resolveVaultEnvironment(fakeDb("gestao_ti_test"))).toBe("real");
  });
  it("sem resposta do banco, falha fechado (real)", async () => {
    expect(await resolveVaultEnvironment(fakeDb(null))).toBe("real");
  });
});

describe("política de segredos", () => {
  it("banco real com identidade não confiável: bloqueado", () => {
    expect(secretsPolicy("real", false)).toEqual({ allowed: false, fictitiousOnly: false, reason: "REAL_SEM_AUTENTICACAO" });
  });
  it("demo e testes: liberado, só com dados fictícios", () => {
    expect(secretsPolicy("demo", false)).toEqual({ allowed: true, fictitiousOnly: true, reason: "OK" });
    expect(secretsPolicy("test", false)).toEqual({ allowed: true, fictitiousOnly: true, reason: "OK" });
  });
  it("banco real com identidade confiável: liberado e sem restrição de dados fictícios", () => {
    expect(secretsPolicy("real", true)).toEqual({ allowed: true, fictitiousOnly: false, reason: "OK" });
  });
});

describe("assertVaultAllowed", () => {
  it("recusa no banco real sem sessão válida, antes de olhar as chaves", async () => {
    expect(await code(assertVaultAllowed(fakeDb("gestao_ti"), {}))).toBe("SEGREDO_BLOQUEADO");
    await expect(assertVaultAllowed(fakeDb("gestao_ti"), { ...KEYS, ACESSOS_CHAVE: KEYS.ACESSOS_CHAVE_TESTE })).rejects.toThrow(/entrar no sistema/);
  });
  it("banco real com sessão válida e chave: devolve o contexto real", async () => {
    const ctx = await assertVaultAllowed(fakeDb("gestao_ti"), { ACESSOS_CHAVE: KEYS.ACESSOS_CHAVE_TESTE }, async () => true);
    expect(ctx.environment).toBe("real");
  });
  it("banco real com sessão válida mas sem a chave: continua fechado", async () => {
    expect(await code(assertVaultAllowed(fakeDb("gestao_ti"), {}, async () => true))).toBe("CHAVE_AUSENTE");
  });
  it("recusa um banco _test fora de teste", async () => {
    outsideTests();
    expect(await code(assertVaultAllowed(fakeDb("gestao_ti_test"), KEYS))).toBe("SEGREDO_BLOQUEADO");
  });
  it("erro ao consultar o banco propaga e nada é liberado", async () => {
    await expect(assertVaultAllowed(failingDb, KEYS)).rejects.toThrow("banco fora do ar");
  });
  it("no banco de testes devolve o contexto com o ambiente e a chave de teste", async () => {
    const ctx = await assertVaultAllowed(fakeDb("gestao_ti_test"), KEYS);
    expect(ctx.environment).toBe("test");
    expect(decryptSecret(encryptSecret("Senha-Ficticia", ctx, 1, "senha"), ctx, 1, "senha")).toBe("Senha-Ficticia");
  });
  it("sem a chave do ambiente, o cofre fica fechado", async () => {
    expect(await code(assertVaultAllowed(fakeDb("gestao_ti_test"), {}))).toBe("CHAVE_AUSENTE");
  });
  it("aceita demo só com o modo demo ligado", async () => {
    outsideTests();
    vi.stubEnv("APP_DATA_MODE", "demo");
    expect((await assertVaultAllowed(fakeDb("gestao_ti_demo"), KEYS)).environment).toBe("demo");
    vi.stubEnv("APP_DATA_MODE", "real");
    expect(await code(assertVaultAllowed(fakeDb("gestao_ti_demo"), KEYS))).toBe("SEGREDO_BLOQUEADO");
  });
});
