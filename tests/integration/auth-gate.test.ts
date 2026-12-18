// A porta de entrada: o proxy, o login/logout e TODAS as Server Actions.
// O banco é substituído por um objeto que acusa qualquer uso: sem sessão, nada pode tocá-lo.
import { readFileSync, readdirSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as access from "@/modules/access/actions";
import * as auth from "@/modules/auth/actions";
import { SESSION_COOKIE, createSessionToken, hashPassword, loginConfig } from "@/modules/auth/domain/login";
import * as knowledge from "@/modules/knowledge/actions";
import * as notifications from "@/modules/notifications/actions";
import * as people from "@/modules/people/actions";
import * as printers from "@/modules/printers/actions";
import * as supplies from "@/modules/supplies/actions";
import * as tickets from "@/modules/tickets/actions";
import { GET as exportReport } from "@/app/(sistema)/historico/exportar/[relatorio]/route";
import { proxy } from "@/proxy";

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  options: new Map<string, Record<string, unknown>>(),
  read: [] as string[],
  dbUsed: [] as string[],
  ip: "10.0.0.1",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      state.read.push(name);
      return state.jar.has(name) ? { name, value: state.jar.get(name)! } : undefined;
    },
    set: (name: string, value: string, options: Record<string, unknown>) => {
      state.jar.set(name, value);
      state.options.set(name, options);
    },
    delete: (name: string) => state.jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": state.ip }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/lib/db", async () => {
  const { getDataMode } = await import("@/lib/data-mode");
  const db = new Proxy({}, {
    get: (_target, prop) => {
      state.dbUsed.push(String(prop));
      throw new Error("o banco não podia ser usado");
    },
  });
  return { db, getDataMode };
});

const PASSWORD = "senha-de-teste-longa";
const env = { LOGIN_USUARIO: "jose", LOGIN_SENHA_HASH: hashPassword(PASSWORD), SESSAO_SEGREDO: "s".repeat(43) };

function configure() {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
}

function validToken() {
  const config = loginConfig(env);
  if (config.state !== "on") throw new Error("configuração de teste inválida");
  return createSessionToken(config);
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const isRedirectTo = (path: string) => expect.objectContaining({ digest: expect.stringContaining(path) });

beforeEach(() => {
  state.jar.clear();
  state.options.clear();
  state.read.length = 0;
  state.dbUsed.length = 0;
  configure();
});
afterEach(() => vi.unstubAllEnvs());

// O proxy deixa passar envios para /login, então cada ação precisa conferir a sessão sozinha.
// Um arquivo novo com "use server" tem de ser incluído nos testes abaixo.
it("todas as Server Actions do projeto são conferidas aqui", () => {
  const found = readdirSync("src", { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.tsx?$/.test(file) && !file.startsWith("generated/"))
    .filter((file) => /^\s*["']use server["']/m.test(readFileSync(`src/${file}`, "utf8")));
  const covered = ["access", "auth", "knowledge", "notifications", "people", "printers", "supplies", "tickets"];
  expect(found.sort()).toEqual(covered.map((name) => `modules/${name}/actions.ts`));
});

describe("proxy", () => {
  const request = (path: string, init: { method?: string; token?: string } = {}) =>
    new NextRequest(`http://localhost:3000${path}`, {
      method: init.method ?? "GET",
      headers: init.token ? { cookie: `${SESSION_COOKIE}=${init.token}` } : {},
    });
  const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

  it("sem sessão, páginas vão para o login", () => {
    for (const path of ["/", "/dashboard", "/prs/PR-2026-0001", "/acessos/1", "/historico/exportar/listagem?formato=pdf", "/login/outra", "/loginx"]) {
      const response = proxy(request(path));
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe("http://localhost:3000/login");
    }
  });

  it("sem sessão, envio de dados é recusado", () => {
    const response = proxy(request("/dashboard", { method: "POST" }));
    expect(response.status).toBe(401);
    expect(passes(response)).toBe(false);
  });

  it("envio feito pelo sistema com sessão vencida é recusado e manda o navegador para o login", () => {
    const action = new NextRequest("http://localhost:3000/dashboard", { method: "POST", headers: { "next-action": "abc123" } });
    const response = proxy(action);
    expect(response.status).toBe(401);
    expect(passes(response)).toBe(false);
    expect(response.headers.get("x-action-redirect")).toBe("/login;replace");
    expect(proxy(request("/dashboard", { method: "POST" })).headers.get("x-action-redirect")).toBeNull();
  });

  it("a tela de login é pública", () => {
    expect(passes(proxy(request("/login")))).toBe(true);
    expect(passes(proxy(request("/login", { method: "POST" })))).toBe(true);
  });

  it("com sessão válida passa; com cookie forjado não", () => {
    expect(passes(proxy(request("/dashboard", { token: validToken() })))).toBe(true);
    expect(passes(proxy(request("/dashboard", { token: "9999999999999.forjado" })))).toBe(false);
  });

  it("em produção sem login configurado, tudo fica fechado", () => {
    vi.stubEnv("LOGIN_USUARIO", "");
    vi.stubEnv("LOGIN_SENHA_HASH", "");
    vi.stubEnv("SESSAO_SEGREDO", "");
    vi.stubEnv("NODE_ENV", "production");
    for (const path of ["/dashboard", "/login"]) expect(proxy(request(path)).status, path).toBe(503);
  });

  it("em desenvolvimento sem login configurado, também fica fechado", () => {
    vi.stubEnv("LOGIN_USUARIO", "");
    vi.stubEnv("LOGIN_SENHA_HASH", "");
    vi.stubEnv("SESSAO_SEGREDO", "");
    for (const path of ["/dashboard", "/login"]) expect(proxy(request(path)).status, path).toBe(503);
  });
});

describe("entrar e sair", () => {
  it("usuário e senha certos criam o cookie protegido e levam ao dashboard", async () => {
    state.ip = "10.0.1.1";
    await expect(auth.loginAction(null, form({ user: "jose", password: PASSWORD }))).rejects.toEqual(isRedirectTo("/dashboard"));
    expect(state.jar.get(SESSION_COOKIE)).toBeTruthy();
    expect(state.options.get(SESSION_COOKIE)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("em produção o cookie só trafega em HTTPS", async () => {
    state.ip = "10.0.1.2";
    vi.stubEnv("NODE_ENV", "production");
    await expect(auth.loginAction(null, form({ user: "jose", password: PASSWORD }))).rejects.toEqual(isRedirectTo("/dashboard"));
    expect(state.options.get(SESSION_COOKIE)).toMatchObject({ secure: true });
  });

  it("senha ou usuário errados: mesma mensagem e nenhum cookie", async () => {
    state.ip = "10.0.1.3";
    const wrongPassword = await auth.loginAction(null, form({ user: "jose", password: "errada" }));
    const wrongUser = await auth.loginAction(null, form({ user: "maria", password: PASSWORD }));
    expect(wrongPassword?.message).toBe("Usuário ou senha incorretos.");
    expect(wrongUser).toEqual(wrongPassword);
    expect(JSON.stringify([wrongPassword, wrongUser])).not.toContain(PASSWORD);
    expect(state.jar.size).toBe(0);
  });

  it("depois de 5 erros, nem a senha certa entra daquele endereço", async () => {
    state.ip = "10.0.1.4";
    for (let i = 0; i < 5; i++) await auth.loginAction(null, form({ user: "jose", password: "errada" }));
    const result = await auth.loginAction(null, form({ user: "jose", password: PASSWORD }));
    expect(result?.message).toMatch(/Muitas tentativas/);
    expect(state.jar.size).toBe(0);
  });

  it("sair apaga o cookie", async () => {
    state.jar.set(SESSION_COOKIE, validToken());
    await expect(auth.logoutAction()).rejects.toEqual(isRedirectTo("/login"));
    expect(state.jar.has(SESSION_COOKIE)).toBe(false);
  });
});

describe("sem sessão, nenhuma Server Action funciona", () => {
  const modules = { access, knowledge, notifications, people, printers, supplies, tickets };
  const actions = Object.entries(modules).flatMap(([moduleName, module]) =>
    Object.entries(module)
      .filter(([, value]) => typeof value === "function")
      .map(([name, fn]) => [`${moduleName}.${name}`, fn as (...args: unknown[]) => Promise<unknown>] as const),
  );

  it("a lista cobre as ações do sistema", () => {
    expect(actions.length).toBeGreaterThan(40);
  });

  it.each(actions)("%s confere a sessão antes de tocar no banco", async (_name, action) => {
    const result = await action(1, form({ id: "1" })).catch((e: unknown) => e);
    expect(state.read).toContain(SESSION_COOKIE);
    expect(state.dbUsed).toEqual([]);
    expect(result).not.toMatchObject({ ok: true });
  });

  // No cofre as ações têm try/catch: o redirecionamento não pode virar "não foi possível salvar".
  it.each(actions.filter(([name]) => name.startsWith("access.")))("%s manda para o login", async (_name, action) => {
    await expect(action(1, form({ id: "1" }))).rejects.toEqual(isRedirectTo("/login"));
  });

  it("a exportação de relatórios também", async () => {
    const request = new NextRequest("http://localhost:3000/historico/exportar/listagem?formato=pdf");
    await expect(exportReport(request, { params: Promise.resolve({ relatorio: "listagem" }) })).rejects.toEqual(isRedirectTo("/login"));
    expect(state.dbUsed).toEqual([]);
  });
});
