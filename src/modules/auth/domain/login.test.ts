import { describe, expect, it } from "vitest";
import {
  SESSION_MAX_AGE,
  attemptLimiter,
  confirmPassword,
  createSessionToken,
  gate,
  hashPassword,
  isValidSessionToken,
  limiterKey,
  loginConfig,
  verifyPassword,
} from "./login";

const hash = hashPassword("senha-de-teste-longa");
const env = { LOGIN_USUARIO: "jose", LOGIN_SENHA_HASH: hash, SESSAO_SEGREDO: "s".repeat(43) };
const on = loginConfig(env);
if (on.state !== "on") throw new Error("configuração de teste inválida");

describe("senha", () => {
  it("aceita a senha certa e recusa as outras", () => {
    expect(verifyPassword("senha-de-teste-longa", hash)).toBe(true);
    expect(verifyPassword("senha-de-teste-longa ", hash)).toBe(false);
    expect(verifyPassword("", hash)).toBe(false);
  });

  it("não guarda a senha e usa sal diferente a cada vez", () => {
    expect(hash).not.toContain("senha-de-teste-longa");
    expect(hashPassword("senha-de-teste-longa")).not.toBe(hash);
  });

  it("o resumo não tem cifrão (o .env do Next trataria como variável)", () => {
    expect(hash).toMatch(/^scrypt:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
  });

  it("resumo malformado nunca confere", () => {
    for (const bad of ["", "scrypt", "scrypt::", "scrypt:abc:", "texto-puro", "md5:a:b"]) {
      expect(verifyPassword("senha-de-teste-longa", bad)).toBe(false);
    }
  });
});

describe("configuração", () => {
  it("sem nenhuma variável: login desligado", () => {
    expect(loginConfig({}).state).toBe("off");
    expect(loginConfig({ LOGIN_USUARIO: "", LOGIN_SENHA_HASH: "", SESSAO_SEGREDO: "" }).state).toBe("off");
  });

  it("pela metade ou fraca: inválida", () => {
    expect(loginConfig({ ...env, LOGIN_USUARIO: "" }).state).toBe("invalid");
    expect(loginConfig({ ...env, LOGIN_SENHA_HASH: "" }).state).toBe("invalid");
    expect(loginConfig({ ...env, SESSAO_SEGREDO: "" }).state).toBe("invalid");
    expect(loginConfig({ ...env, SESSAO_SEGREDO: "curto" }).state).toBe("invalid");
    expect(loginConfig({ ...env, LOGIN_SENHA_HASH: "minha-senha" }).state).toBe("invalid");
  });
});

describe("confirmar a senha (revelar uma senha do cofre)", () => {
  const guard = () => attemptLimiter();
  it("aceita a senha certa e recusa a errada", () => {
    expect(confirmPassword(on, guard(), "ip", "senha-de-teste-longa")).toBe("ok");
    expect(confirmPassword(on, guard(), "ip", "outra")).toBe("wrong");
  });
  it("senha enorme é recusada sem calcular o resumo", () => {
    expect(confirmPassword(on, guard(), "ip", "a".repeat(201))).toBe("wrong");
  });
  it("depois de 5 erros bloqueia até a senha certa", () => {
    const limiter = guard();
    for (let i = 0; i < 5; i++) expect(confirmPassword(on, limiter, "ip", "errada")).toBe("wrong");
    expect(confirmPassword(on, limiter, "ip", "senha-de-teste-longa")).toBe("blocked");
    expect(confirmPassword(on, limiter, "outro-ip", "senha-de-teste-longa")).toBe("ok");
  });
  it("acerto zera as falhas", () => {
    const limiter = guard();
    for (let i = 0; i < 4; i++) confirmPassword(on, limiter, "ip", "errada");
    expect(confirmPassword(on, limiter, "ip", "senha-de-teste-longa")).toBe("ok");
    for (let i = 0; i < 4; i++) expect(confirmPassword(on, limiter, "ip", "errada")).toBe("wrong");
  });
});
describe("sessão", () => {
  it("dura 8 horas", () => {
    expect(SESSION_MAX_AGE).toBe(8 * 60 * 60);
  });
  const now = 1_800_000_000_000;
  const token = createSessionToken(on, now);

  it("vale até vencer", () => {
    expect(isValidSessionToken(token, on, now)).toBe(true);
    expect(isValidSessionToken(token, on, now + SESSION_MAX_AGE * 1000 - 1000)).toBe(true);
    expect(isValidSessionToken(token, on, now + SESSION_MAX_AGE * 1000 + 1000)).toBe(false);
  });

  it("recusa cookie adulterado, vazio ou inventado", () => {
    const [exp, mac] = token.split(".");
    for (const bad of [undefined, "", "1", `${exp}.`, `.${mac}`, `${Number(exp) + 999}.${mac}`, `${token}x`, `${token}.x`]) {
      expect(isValidSessionToken(bad, on, now)).toBe(false);
    }
  });

  it("trocar o segredo ou a senha derruba as sessões antigas", () => {
    expect(isValidSessionToken(token, { ...on, secret: "t".repeat(43) }, now)).toBe(false);
    expect(isValidSessionToken(token, { ...on, passwordHash: hashPassword("outra-senha-longa") }, now)).toBe(false);
    expect(isValidSessionToken(token, { ...on, user: "outra" }, now)).toBe(false);
  });
});

describe("porteiro", () => {
  it("com login: só entra com sessão válida", () => {
    expect(gate(on, createSessionToken(on))).toBe("allow");
    expect(gate(on, undefined)).toBe("login");
    expect(gate(on, undefined)).toBe("login");
  });

  it("sem login: fechado em qualquer ambiente", () => {
    expect(gate({ state: "off" }, undefined)).toBe("misconfigured");
    expect(gate({ state: "off" }, undefined)).toBe("misconfigured");
  });

  it("configuração inválida fecha em qualquer ambiente", () => {
    const invalid = loginConfig({ LOGIN_USUARIO: "jose" });
    expect(gate(invalid, undefined)).toBe("misconfigured");
    expect(gate(invalid, undefined)).toBe("misconfigured");
  });
});

describe("limite de tentativas", () => {
  it("bloqueia depois de 5 erros e libera após 15 minutos", () => {
    const limiter = attemptLimiter();
    for (let i = 0; i < 4; i++) limiter.fail("a", 0);
    expect(limiter.blocked("a", 0)).toBe(false);
    limiter.fail("a", 0);
    expect(limiter.blocked("a", 0)).toBe(true);
    expect(limiter.blocked("b", 0)).toBe(false);
    expect(limiter.blocked("a", 15 * 60_000 + 1)).toBe(false);
  });

  it("acertar zera a contagem", () => {
    const limiter = attemptLimiter();
    for (let i = 0; i < 5; i++) limiter.fail("a", 0);
    limiter.reset("a");
    expect(limiter.blocked("a", 0)).toBe(false);
  });
});

describe("freio de tentativas contra quem troca de endereço", () => {
  it("endereços IPv6 do mesmo bloco contam como um só", () => {
    expect(limiterKey("2001:db8:1:2::1")).toBe(limiterKey("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff"));
    expect(limiterKey("2001:db8:1:3::1")).not.toBe(limiterKey("2001:db8:1:2::1"));
    expect(limiterKey("2001:db8::1")).toBe(limiterKey("2001:db8:0:0:9::"));
    expect(limiterKey("203.0.113.7")).toBe("203.0.113.7");
    expect(limiterKey("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
    expect(limiterKey("local")).toBe("local");
  });

  it("lotar a memória do freio não solta quem acabou de ser bloqueado", () => {
    const limiter = attemptLimiter();
    for (let i = 0; i < 999; i++) limiter.fail(`antigo-${i}`, 0);
    for (let i = 0; i < 5; i++) limiter.fail("atacante", 0);
    limiter.fail("novo", 0);
    expect(limiter.blocked("atacante", 0)).toBe(true);
  });
});
