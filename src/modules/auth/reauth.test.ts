import { afterEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "./domain/login";

const req = vi.hoisted(() => ({ ip: "203.0.113.7" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": `${req.ip}, 10.0.0.1` }) }));
import { confirmLoginPassword } from "./reauth";

const PASSWORD = "senha-de-teste-longa";
function configure(on = true) {
  vi.stubEnv("LOGIN_USUARIO", on ? "jose" : "");
  vi.stubEnv("LOGIN_SENHA_HASH", on ? hashPassword(PASSWORD) : "");
  vi.stubEnv("SESSAO_SEGREDO", on ? "s".repeat(43) : "");
}
afterEach(() => vi.unstubAllEnvs());

describe("confirmLoginPassword", () => {
  it("senha certa confere e errada não", async () => {
    configure();
    req.ip = "198.51.100.1";
    expect(await confirmLoginPassword(PASSWORD)).toBe("ok");
    expect(await confirmLoginPassword("errada")).toBe("wrong");
  });
  it("bloqueia o endereço depois de 5 erros, sem afetar outro endereço", async () => {
    configure();
    req.ip = "198.51.100.2";
    for (let i = 0; i < 5; i++) expect(await confirmLoginPassword("errada")).toBe("wrong");
    expect(await confirmLoginPassword(PASSWORD)).toBe("blocked");
    req.ip = "198.51.100.3";
    expect(await confirmLoginPassword(PASSWORD)).toBe("ok");
  });
  it("sem login configurado devolve off e nunca confere", async () => {
    configure(false);
    expect(await confirmLoginPassword(PASSWORD)).toBe("off");
  });
});
