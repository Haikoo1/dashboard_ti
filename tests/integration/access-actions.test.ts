// Server Actions do cofre no banco de TESTES: a senha nunca volta no resultado nem vai para o log, quem
// não pode ver recebe a mesma resposta de "inexistente", revelar não atualiza a página. Só dados fictícios.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// O módulo de conexão escolhe o banco pelo ambiente: aponta para o banco de TESTES antes de importar.
vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Recusado: TEST_DATABASE_URL precisa apontar para um banco _test.");
  process.env.DATABASE_URL = url;
  process.env.APP_DATA_MODE = "real";
});

const state = vi.hoisted(() => ({ userId: 0, failWith: null as string | null, refresh: vi.fn(), redirect: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: state.refresh }));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => undefined,
  redirect: (url: string) => {
    state.redirect(url);
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/modules/people/current-user", () => ({
  getCurrentUser: async () => {
    if (state.failWith) throw new Error(state.failWith);
    if (!state.userId) return null;
    const { db } = await import("@/lib/db");
    return db.user.findUnique({ where: { id: state.userId } });
  },
}));

// A senha do login (confirmação a cada revelação) é simulada: só a senha fictícia abaixo confere.
const LOGIN_PASSWORD = "Login-Fict1cio#2026";
vi.mock("@/modules/auth/reauth", () => ({
  confirmLoginPassword: async (password: string) => (password === "Login-Fict1cio#2026" ? "ok" : "wrong"),
}));
import { db } from "@/lib/db";
import {
  changeAccessStatusAction,
  clearSecretAction,
  copySecretAction,
  revealSecretAction,
  saveAccessAction,
  saveAccessCategoryAction,
  setSecretAction,
} from "@/modules/access/actions";
import { createAccess } from "@/modules/access/service/access-service";
import { resetDatabase } from "../helpers/scenario";

afterAll(() => db.$disconnect());

const KEY = Buffer.alloc(32, 21).toString("base64");
const PASSWORD = "Acao-Fict1cia#2026";
const OTHER = "Outra-Fict1cia#88";

beforeAll(() => {
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

let ids: { admin: number; tech: number; requester: number; category: number };

beforeEach(async () => {
  await resetDatabase(db);
  state.userId = 0;
  state.failWith = null;
  state.refresh.mockClear();
  state.redirect.mockClear();
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Solicitante", "SOLICITANTE"),
    category: (await db.accessCategory.create({ data: { name: "Servidores", sortOrder: 1 } })).id,
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
  vi.restoreAllMocks();
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const make = (extra: Record<string, unknown> = {}, secret?: string) =>
  createAccess(db, ids.admin, { name: "Painel do roteador", categoryId: ids.category, ...extra }, { secret });
const events = (type: string) => db.accessEvent.findMany({ where: { type: type as never }, orderBy: { id: "asc" } });

describe("revelar e copiar", () => {
  it("sem a senha do login certa, nada é revelado nem registrado", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.admin;
    for (const bad of ["", "errada", "x".repeat(300)]) {
      expect(await revealSecretAction(a.id, bad)).toEqual({ ok: false, message: "Senha do login incorreta." });
    }
    expect((await events("SENHA_REVELADA")).length).toBe(0);
  });
  it("devolve a senha a quem pode e registra; sem usuário escolhido, não devolve", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.tech;
    expect(await revealSecretAction(a.id, LOGIN_PASSWORD)).toEqual({ ok: true, secret: PASSWORD });
    state.userId = ids.admin;
    expect(await revealSecretAction(a.id, LOGIN_PASSWORD)).toEqual({ ok: true, secret: PASSWORD });
    state.userId = 0;
    const none = await revealSecretAction(a.id, LOGIN_PASSWORD);
    expect(none.ok).toBe(false);
    expect(JSON.stringify(none)).not.toContain(PASSWORD);
    expect((await events("SENHA_REVELADA")).map((e) => e.actorId)).toEqual([ids.tech, ids.admin]);
  });

  it("revelar NUNCA atualiza a página (sem refresh); salvar atualiza", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.admin;
    await revealSecretAction(a.id, LOGIN_PASSWORD);
    await copySecretAction(a.id);
    expect(state.refresh).not.toHaveBeenCalled();
    await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: a.updatedAt.toISOString(), to: "ARQUIVADO" }));
    expect(state.refresh).toHaveBeenCalledTimes(1);
  });

  it("técnico em acesso 'Somente administradores' recebe a MESMA resposta de um id que não existe; solicitante é negado", async () => {
    const hidden = await make({ visibility: "SOMENTE_ADMIN" }, PASSWORD);
    state.userId = ids.tech;
    const forbidden = await revealSecretAction(hidden.id, LOGIN_PASSWORD);
    const missing = await revealSecretAction(999_999, LOGIN_PASSWORD);
    expect(forbidden).toEqual(missing);
    expect(forbidden.ok).toBe(false);
    state.userId = ids.requester;
    const denied = await revealSecretAction(hidden.id, LOGIN_PASSWORD);
    expect(denied.ok).toBe(false);
    expect(JSON.stringify([forbidden, denied])).not.toContain(PASSWORD);
  });

  it("entrada inválida (não é número) é recusada sem erro cru", async () => {
    state.userId = ids.admin;
    for (const bad of ["1", null, undefined, 1.5, -2, 3_000_000_000]) {
      const result = await revealSecretAction(bad as never, LOGIN_PASSWORD);
      expect(result.ok).toBe(false);
    }
    expect((await copySecretAction("1" as never)).ok).toBe(false);
  });

  it("cópia registrada; no banco real (sem login confiável) nada é entregue", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.tech;
    expect(await copySecretAction(a.id)).toMatchObject({ ok: true });
    expect(await events("SENHA_COPIADA")).toHaveLength(1);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const blocked = await revealSecretAction(a.id, LOGIN_PASSWORD);
    expect(blocked.ok).toBe(false);
    expect(JSON.stringify(blocked)).not.toContain(PASSWORD);
  });

  it("falha do cofre (cifrado trocado de lugar): mensagem fixa e log sem a senha", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await make({ name: "Acesso A" }, PASSWORD);
    const b = await make({ name: "Acesso B" }, OTHER);
    const cipher = (await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true } })).encrypted;
    await db.accessSecret.update({ where: { accessId: b.id }, data: { encrypted: cipher } });
    state.userId = ids.admin;
    const result = await revealSecretAction(b.id, LOGIN_PASSWORD);
    expect(result.ok).toBe(false);
    expect(JSON.stringify([result, log.mock.calls])).not.toMatch(new RegExp(`${PASSWORD}|${OTHER}|${cipher}`));
  });
});

describe("salvar com senha: ela não volta no resultado", () => {
  it("erro de validação devolve o que foi digitado, MENOS a senha", async () => {
    state.userId = ids.admin;
    const result = await saveAccessAction(
      null,
      form({ name: "Roteador", categoryId: String(ids.category), url: "javascript:alert(1)", username: "suporte", secret: PASSWORD }),
    );
    expect(result.ok).toBe(false);
    expect(result.field).toBe("url");
    expect(result.values).toMatchObject({ name: "Roteador", username: "suporte" });
    expect(result.values).not.toHaveProperty("secret");
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(await db.access.count()).toBe(0);
  });

  it("sucesso grava, cifra e redireciona para o acesso; a senha só se lê pela revelação", async () => {
    state.userId = ids.admin;
    await expect(saveAccessAction(null, form({ name: "Roteador", categoryId: String(ids.category), secret: PASSWORD }))).rejects.toThrow(/NEXT_REDIRECT/);
    const saved = await db.access.findFirstOrThrow();
    expect(state.redirect).toHaveBeenCalledWith(`/acessos/${saved.id}?salvo=1`);
    const stored = await db.accessSecret.findUniqueOrThrow({ where: { accessId: saved.id }, select: { encrypted: true } });
    expect(stored.encrypted).not.toContain(PASSWORD);
    expect(await revealSecretAction(saved.id, LOGIN_PASSWORD)).toEqual({ ok: true, secret: PASSWORD });
  });

  it("técnico não cadastra: recusado, sem senha no retorno e nada gravado", async () => {
    state.userId = ids.tech;
    const result = await saveAccessAction(null, form({ name: "Roteador", categoryId: String(ids.category), secret: PASSWORD }));
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(await db.access.count()).toBe(0);
    expect(state.redirect).not.toHaveBeenCalled();
  });

  it("editar sem a data de leitura atual dá conflito (nada é sobrescrito)", async () => {
    const a = await make({ name: "Antes" });
    state.userId = ids.admin;
    const stale = new Date(a.updatedAt.getTime() - 60_000).toISOString();
    const result = await saveAccessAction(null, form({ id: String(a.id), name: "Depois", categoryId: String(ids.category), expectedUpdatedAt: stale }));
    expect(result).toMatchObject({ ok: false });
    expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).name).toBe("Antes");
  });
});

describe("trocar e apagar a senha", () => {
  it("troca: erro devolve sem a senha; sucesso muda o que a revelação entrega", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.admin;
    const tooLong = await setSecretAction(null, form({ id: String(a.id), secret: "x".repeat(5000) }));
    expect(tooLong.ok).toBe(false);
    expect(tooLong.values).not.toHaveProperty("secret");
    expect(await setSecretAction(null, form({ id: String(a.id), secret: OTHER }))).toMatchObject({ ok: true, message: "Senha trocada." });
    expect(await revealSecretAction(a.id, LOGIN_PASSWORD)).toEqual({ ok: true, secret: OTHER });
    expect(await clearSecretAction(null, form({ id: String(a.id) }))).toMatchObject({ ok: true });
    expect((await revealSecretAction(a.id, LOGIN_PASSWORD)).ok).toBe(false);
  });

  it("técnico não troca nem apaga", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.tech;
    expect((await setSecretAction(null, form({ id: String(a.id), secret: OTHER }))).ok).toBe(false);
    expect((await clearSecretAction(null, form({ id: String(a.id) }))).ok).toBe(false);
    state.userId = ids.admin;
    expect(await revealSecretAction(a.id, LOGIN_PASSWORD)).toEqual({ ok: true, secret: PASSWORD });
  });
});

describe("arquivar, reativar e categorias", () => {
  it("arquiva e reativa; situação inválida é recusada", async () => {
    const a = await make();
    state.userId = ids.admin;
    expect(await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: a.updatedAt.toISOString(), to: "ARQUIVADO" }))).toMatchObject({ ok: true });
    const archived = await db.access.findUniqueOrThrow({ where: { id: a.id } });
    expect(archived.status).toBe("ARQUIVADO");
    expect(await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: archived.updatedAt.toISOString(), to: "ATIVO" }))).toMatchObject({ ok: true });
    expect((await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: archived.updatedAt.toISOString(), to: "APAGADO" }))).ok).toBe(false);
  });

  it("administrador cadastra e edita categorias; técnico não", async () => {
    state.userId = ids.admin;
    expect(await saveAccessCategoryAction(null, form({ name: "Redes", sortOrder: "2" }))).toMatchObject({ ok: true, message: "Categoria cadastrada." });
    const created = await db.accessCategory.findFirstOrThrow({ where: { name: "Redes" } });
    expect(await saveAccessCategoryAction(null, form({ id: String(created.id), name: "Redes e Wi-Fi", sortOrder: "3", active: "on" }))).toMatchObject({ ok: true });
    expect((await db.accessCategory.findUniqueOrThrow({ where: { id: created.id } })).name).toBe("Redes e Wi-Fi");
    state.userId = ids.tech;
    expect((await saveAccessCategoryAction(null, form({ name: "Outra" }))).ok).toBe(false);
  });
});

describe("erros inesperados, campos de senha com outros nomes e ambiente real", () => {
  it("erro inesperado (fora do service) com a senha na mensagem: resposta fixa e log só com o nome do erro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await make({}, PASSWORD);
    state.userId = ids.admin;
    state.failWith = `banco caiu com ${PASSWORD}`;
    const results = [
      await revealSecretAction(a.id, LOGIN_PASSWORD),
      await copySecretAction(a.id),
      await setSecretAction(null, form({ id: String(a.id), secret: PASSWORD })),
    ];
    for (const result of results) expect(result.ok).toBe(false);
    expect(JSON.stringify([results, log.mock.calls])).not.toContain(PASSWORD);
    expect(log).toHaveBeenCalledTimes(3);
  });

  it("qualquer campo com nome de senha (senhaNova, password) é filtrado do eco", async () => {
    state.userId = ids.admin;
    const result = await saveAccessCategoryAction(null, form({ name: "", senhaNova: PASSWORD, password: PASSWORD, secretKey: PASSWORD, outro: "visivel" }));
    expect(result.ok).toBe(false);
    expect(result.values).toEqual({ name: "", outro: "visivel" });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it("edição sem a data da leitura (expectedUpdatedAt) é recusada e nada muda", async () => {
    const a = await make({ name: "Antes" });
    state.userId = ids.admin;
    const result = await saveAccessAction(null, form({ id: String(a.id), name: "Depois", categoryId: String(ids.category) }));
    expect(result.ok).toBe(false);
    expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).name).toBe("Antes");
  });

  it("no banco real (sem login confiável): guardar e trocar senha são recusados e nada é gravado", async () => {
    const a = await make({});
    state.userId = ids.admin;
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const created = await saveAccessAction(null, form({ name: "Outro", categoryId: String(ids.category), secret: PASSWORD }));
    const changed = await setSecretAction(null, form({ id: String(a.id), secret: PASSWORD }));
    for (const result of [created, changed]) {
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain(PASSWORD);
    }
    expect(await db.accessSecret.count()).toBe(0);
    expect(await db.access.count()).toBe(1);
  });

  it("técnico não arquiva nem reativa; solicitante não usa nenhuma ação; técnico não copia acesso 'Somente administradores'", async () => {
    const a = await make({}, PASSWORD);
    const hidden = await make({ name: "Oculto", visibility: "SOMENTE_ADMIN" }, OTHER);
    state.userId = ids.tech;
    expect((await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: a.updatedAt.toISOString(), to: "ARQUIVADO" }))).ok).toBe(false);
    expect((await copySecretAction(hidden.id)).ok).toBe(false);
    state.userId = ids.requester;
    const attempts = [
      await revealSecretAction(a.id, LOGIN_PASSWORD),
      await copySecretAction(a.id),
      await setSecretAction(null, form({ id: String(a.id), secret: OTHER })),
      await clearSecretAction(null, form({ id: String(a.id) })),
      await saveAccessAction(null, form({ name: "Novo", categoryId: String(ids.category) })),
      await changeAccessStatusAction(null, form({ id: String(a.id), expectedUpdatedAt: a.updatedAt.toISOString(), to: "ARQUIVADO" })),
      await saveAccessCategoryAction(null, form({ name: "Nova" })),
    ];
    for (const result of attempts) expect(result.ok).toBe(false);
    expect(JSON.stringify(attempts)).not.toContain(PASSWORD);
    expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ATIVO");
    expect(await db.access.count()).toBe(2);
    expect(await events("SENHA_REVELADA")).toHaveLength(0);
    expect(await events("SENHA_COPIADA")).toHaveLength(0);
  });
});

describe("sem usuário escolhido e usuário inativo: todas as ações negam", () => {
  it.each(["sem usuário", "administrador inativo"])("%s", async (who) => {
    const a = await make({}, PASSWORD);
    if (who === "administrador inativo") {
      await db.user.update({ where: { id: ids.admin }, data: { active: false } });
      state.userId = ids.admin;
    } else state.userId = 0;
    const id = String(a.id);
    const expectedUpdatedAt = a.updatedAt.toISOString();
    const attempts = [
      await revealSecretAction(a.id, LOGIN_PASSWORD),
      await copySecretAction(a.id),
      await saveAccessAction(null, form({ name: "Novo", categoryId: String(ids.category) })),
      await saveAccessAction(null, form({ id, name: "Mudado", categoryId: String(ids.category), expectedUpdatedAt })),
      await changeAccessStatusAction(null, form({ id, expectedUpdatedAt, to: "ARQUIVADO" })),
      await changeAccessStatusAction(null, form({ id, expectedUpdatedAt, to: "ATIVO" })),
      await setSecretAction(null, form({ id, secret: OTHER })),
      await clearSecretAction(null, form({ id })),
      await saveAccessCategoryAction(null, form({ name: "Nova" })),
    ];
    for (const result of attempts) expect(result.ok).toBe(false);
    expect(JSON.stringify(attempts)).not.toContain(PASSWORD);
    const after = await db.access.findUniqueOrThrow({ where: { id: a.id } });
    expect(after).toMatchObject({ name: a.name, status: "ATIVO" });
    expect(await db.access.count()).toBe(1);
    expect(await db.accessSecret.count()).toBe(1);
    expect(await db.accessCategory.count()).toBe(1);
    expect(await events("SENHA_REVELADA")).toHaveLength(0);
    expect(await events("SENHA_COPIADA")).toHaveLength(0);
  });
});
