import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionToken, hashPassword, loginConfig } from "./domain/login";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, fail: false }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (jar.fail) throw new Error("fora de uma requisição");
    return { get: (name: string) => (name === "sessao" && jar.value !== undefined ? { value: jar.value } : undefined) };
  },
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined }));
import { hasValidSession } from "./session-trust";

const ENV = { LOGIN_USUARIO: "jose", LOGIN_SENHA_HASH: hashPassword("senha-de-teste-longa"), SESSAO_SEGREDO: "s".repeat(43) };
const config = loginConfig(ENV);
if (config.state !== "on") throw new Error("configuração de teste inválida");

function login(env: Record<string, string> = ENV) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
}
afterEach(() => {
  vi.unstubAllEnvs();
  jar.value = undefined;
  jar.fail = false;
});

describe("hasValidSession", () => {
  it("cookie assinado e dentro da validade: sessão válida", async () => {
    login();
    jar.value = createSessionToken(config);
    expect(await hasValidSession()).toBe(true);
  });
  it("sem cookie, adulterado ou vencido: sem sessão", async () => {
    login();
    expect(await hasValidSession()).toBe(false);
    jar.value = `${createSessionToken(config).split(".")[0]}.assinatura-falsa`;
    expect(await hasValidSession()).toBe(false);
    jar.value = createSessionToken(config, Date.now() - 9 * 60 * 60 * 1000);
    expect(await hasValidSession()).toBe(false);
  });
  it("login sem configuração: sem sessão, mesmo com cookie", async () => {
    const token = createSessionToken(config);
    jar.value = token;
    for (const k of Object.keys(ENV)) vi.stubEnv(k, "");
    expect(await hasValidSession()).toBe(false);
  });
  it("fora de uma requisição (cookies() falha): sem sessão", async () => {
    login();
    jar.fail = true;
    expect(await hasValidSession()).toBe(false);
  });
});
