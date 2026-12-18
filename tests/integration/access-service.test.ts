// Services do cofre de acessos no banco de TESTES: permissões, auditoria, transações, trava de
// identidade, vazamento de segredo e corridas. Só dados fictícios.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptSecret } from "@/modules/access/domain/crypto";
import { assertVaultAllowed } from "@/modules/access/domain/identity-trust";
import { AccessError, type AccessErrorCode } from "@/modules/access/domain/rules";
import { archiveAccess, createAccess, reactivateAccess, updateAccess } from "@/modules/access/service/access-service";
import { createAccessCategory, updateAccessCategory } from "@/modules/access/service/category-service";
import { MAX_DENIALS_PER_WINDOW, toAccessError } from "@/modules/access/service/guard";
import { SECRET_FIELD, clearAccessSecret, setAccessSecret } from "@/modules/access/service/secret-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const KEY = Buffer.alloc(32, 7).toString("base64");
const PASSWORD = "Fict1cia-Senha#2026";
const OTHER_PASSWORD = "Outra-Fict1cia#99";

beforeAll(() => {
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

let ids: { admin: number; tech: number; requester: number; category: number; inactiveCategory: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Solicitante", "SOLICITANTE"),
    category: (await db.accessCategory.create({ data: { name: "Servidores" } })).id,
    inactiveCategory: (await db.accessCategory.create({ data: { name: "Antiga", active: false } })).id,
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
  vi.restoreAllMocks();
});

const input = (extra: Record<string, unknown> = {}) => ({ name: "Painel do roteador", categoryId: ids.category, ...extra });
const create = (extra: Record<string, unknown> = {}, secret?: string) => createAccess(db, ids.admin, input(extra), { secret });
const events = (accessId?: number) => db.accessEvent.findMany({ where: accessId === undefined ? {} : { accessId }, orderBy: { id: "asc" } });

async function rejection(promise: Promise<unknown>): Promise<AccessError> {
  try {
    await promise;
  } catch (e) {
    expect(e).toBeInstanceOf(AccessError);
    return e as AccessError;
  }
  throw new Error("Era esperado um erro.");
}
const code = async (promise: Promise<unknown>): Promise<AccessErrorCode> => (await rejection(promise)).code;

describe("categorias", () => {
  it("o administrador cadastra e edita; nome repetido (sem diferença de maiúsculas) é recusado", async () => {
    const c = await createAccessCategory(db, ids.admin, { name: "  Redes ", sortOrder: "2", active: "on" });
    expect(c).toMatchObject({ name: "Redes", sortOrder: 2, active: true });
    const dup = await rejection(createAccessCategory(db, ids.admin, { name: "REDES" }));
    expect(dup).toMatchObject({ code: "DUPLICADO", field: "name" });
    const renamed = await updateAccessCategory(db, ids.admin, { id: c.id, name: "Redes e Wi-Fi", active: "on" });
    expect(renamed.name).toBe("Redes e Wi-Fi");
    expect(await code(updateAccessCategory(db, ids.admin, { id: c.id, name: "servidores" }))).toBe("DUPLICADO");
    expect(await code(updateAccessCategory(db, ids.admin, { id: 999_999, name: "Qualquer" }))).toBe("NAO_ENCONTRADO");
  });

  it("técnico, solicitante e usuário inativo não alteram categorias", async () => {
    expect(await code(createAccessCategory(db, ids.tech, { name: "Nova" }))).toBe("SEM_PERMISSAO");
    expect(await code(createAccessCategory(db, ids.requester, { name: "Nova" }))).toBe("SEM_PERMISSAO");
    expect(await code(updateAccessCategory(db, ids.tech, { id: ids.category, name: "Outro nome" }))).toBe("SEM_PERMISSAO");
    await db.user.update({ where: { id: ids.admin }, data: { active: false } });
    expect(await code(createAccessCategory(db, ids.admin, { name: "Nova" }))).toBe("USUARIO_INVALIDO");
    expect(await db.accessCategory.count()).toBe(2);
  });

  it("dados inválidos viram erro de campo, sem gravar", async () => {
    expect(await rejection(createAccessCategory(db, ids.admin, { name: "R" }))).toMatchObject({ code: "DADOS_INVALIDOS", field: "name" });
    expect(await db.accessCategory.count()).toBe(2);
  });
});

describe("cadastro", () => {
  it("cria ativo, para a equipe de TI, sem senha, e registra CRIADO sem lista de campos", async () => {
    const a = await create({ url: "https://roteador.local", username: "admin" });
    expect(a).toMatchObject({ name: "Painel do roteador", status: "ATIVO", visibility: "EQUIPE_TI", createdById: ids.admin, updatedById: ids.admin, url: "https://roteador.local", username: "admin" });
    expect(await db.accessSecret.count()).toBe(0);
    const [e] = await events(a.id);
    expect(e).toMatchObject({ type: "CRIADO", actorId: ids.admin, changes: null, reason: null });
    expect(await events()).toHaveLength(1);
  });

  it("o retorno não tem nenhum campo de senha", async () => {
    const a = await create({}, PASSWORD);
    expect(Object.keys(a).filter((k) => /senh|secret|passw|encrypt|cipher/i.test(k))).toEqual([]);
    expect(JSON.stringify(a)).not.toContain(PASSWORD);
  });

  it("com senha: cria, cifra com o id do acesso, grava e audita (CRIADO e SENHA_DEFINIDA)", async () => {
    const a = await create({}, PASSWORD);
    const row = await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } });
    expect(row.updatedById).toBe(ids.admin);
    expect(row.encrypted).not.toContain(PASSWORD);
    const ctx = await assertVaultAllowed(db);
    expect(decryptSecret(row.encrypted, ctx, a.id, SECRET_FIELD)).toBe(PASSWORD);
    expect(() => decryptSecret(row.encrypted, ctx, a.id + 1, SECRET_FIELD)).toThrow(); // presa ao registro
    expect((await events(a.id)).map((e) => e.type)).toEqual(["CRIADO", "SENHA_DEFINIDA"]);
  });

  it("senha vazia no formulário significa 'sem senha'", async () => {
    const a = await create({}, "");
    expect(await db.accessSecret.count({ where: { accessId: a.id } })).toBe(0);
  });

  it("só o administrador cadastra; a tentativa negada fica na auditoria sem acesso", async () => {
    expect(await code(createAccess(db, ids.tech, input()))).toBe("SEM_PERMISSAO");
    expect(await code(createAccess(db, ids.requester, input()))).toBe("SEM_PERMISSAO");
    expect(await db.access.count()).toBe(0);
    const denied = await events();
    expect(denied.map((e) => [e.type, e.reason, e.actorId, e.accessId])).toEqual([
      ["ACESSO_NEGADO", "SEM_PERMISSAO", ids.tech, null],
      ["ACESSO_NEGADO", "SEM_PERMISSAO", ids.requester, null],
    ]);
  });

  it("usuário inexistente: negado, e a auditoria não aponta usuário", async () => {
    expect(await code(createAccess(db, 999_999, input()))).toBe("USUARIO_INVALIDO");
    expect((await events()).map((e) => [e.reason, e.actorId])).toEqual([["USUARIO_INVALIDO", null]]);
  });

  it("categoria inexistente ou desativada é recusada", async () => {
    expect(await rejection(create({ categoryId: ids.inactiveCategory }))).toMatchObject({ code: "DADOS_INVALIDOS", field: "categoryId" });
    expect(await code(create({ categoryId: 999_999 }))).toBe("DADOS_INVALIDOS");
    expect(await db.access.count()).toBe(0);
    expect(await events()).toHaveLength(0); // erro de preenchimento não é tentativa negada
  });

  it("dados inválidos não gravam nada, nem senha; o erro não repete a senha", async () => {
    const e = await rejection(create({ url: "https://admin:senha@host" }, PASSWORD));
    expect(e.code).toBe("DADOS_INVALIDOS");
    expect(e.message).not.toContain(PASSWORD);
    expect(await db.access.count()).toBe(0);
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("senha inválida (longa demais ou caractere inválido) é recusada sem ecoar o valor", async () => {
    const tooLong = "x".repeat(5000);
    for (const bad of [tooLong, "a\u0000b", "x\ud800"]) {
      const e = await rejection(create({}, bad));
      expect(e).toMatchObject({ code: "DADOS_INVALIDOS", field: "secret" });
      expect(e.message).not.toContain(bad);
    }
    expect(await db.access.count()).toBe(0);
  });
});

describe("trava de identidade e chave", () => {
  it("banco REAL (sem autenticação confiável): não guarda senha, não deixa nada para trás e audita COFRE_FECHADO", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const e = await rejection(create({}, PASSWORD));
    expect(e.code).toBe("COFRE_FECHADO");
    expect(e.message).toMatch(/entrar no sistema/);
    expect(await db.access.count()).toBe(0);
    expect(await db.accessSecret.count()).toBe(0);
    expect((await events()).map((x) => [x.type, x.reason, x.actorId])).toEqual([["ACESSO_NEGADO", "COFRE_FECHADO", ids.admin]]);
  });

  it("no banco real o cadastro SEM senha continua funcionando; trocar senha não", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const a = await create();
    expect(await code(setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD }))).toBe("COFRE_FECHADO");
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("chave ausente ou inválida: COFRE_FECHADO com mensagem fixa", async () => {
    for (const bad of ["", "nao-e-base64"]) {
      vi.stubEnv("ACESSOS_CHAVE_TESTE", bad);
      const e = await rejection(create({}, PASSWORD));
      expect(e.code).toBe("COFRE_FECHADO");
      expect(e.message).not.toContain(PASSWORD);
      expect(e.message).not.toContain(bad || "x-vazio");
    }
    expect(await db.access.count()).toBe(0);
  });
});

describe("edição", () => {
  it("editar sem informar a visibilidade mantém a gravada e não registra mudança dela", async () => {
    const a = await create({ visibility: "SOMENTE_ADMIN" });
    const updated = await updateAccess(db, ids.admin, { ...input({ name: "Só o nome" }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect(updated.visibility).toBe("SOMENTE_ADMIN");
    const e = (await events(a.id)).at(-1)!;
    expect(JSON.stringify(e.changes)).not.toContain("visibilidade");
  });

  it("grava os campos, o autor e audita só os NOMES dos campos alterados", async () => {
    const a = await create({ url: "https://antigo.local" });
    const updated = await updateAccess(db, ids.admin, { ...input({ name: "Roteador novo", url: "https://novo.local", description: "Descrição fictícia", visibility: "SOMENTE_ADMIN" }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect(updated).toMatchObject({ name: "Roteador novo", url: "https://novo.local", visibility: "SOMENTE_ADMIN", updatedById: ids.admin });
    const e = (await events(a.id)).at(-1)!;
    expect(e.type).toBe("EDITADO");
    expect((e.changes as string[]).sort()).toEqual(["descricao", "nome", "url", "visibilidade"]);
    expect(JSON.stringify(e)).not.toMatch(/Roteador novo|novo\.local|Descrição fictícia/);
  });

  it("mudar de categoria registra 'categoria'; categoria desativada não serve de destino, mas pode continuar onde está", async () => {
    const a = await create();
    const other = await createAccessCategory(db, ids.admin, { name: "Redes", active: "on" });
    const moved = await updateAccess(db, ids.admin, { ...input({ categoryId: other.id }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect((await events(a.id)).at(-1)!.changes).toEqual(["categoria"]);
    expect(await rejection(updateAccess(db, ids.admin, { ...input({ categoryId: ids.inactiveCategory }), id: a.id, expectedUpdatedAt: moved.updatedAt }))).toMatchObject({ field: "categoryId" });
    await updateAccessCategory(db, ids.admin, { id: other.id, name: "Redes", active: "" }); // desativa a categoria atual
    const stay = await updateAccess(db, ids.admin, { ...input({ categoryId: other.id, name: "Mesmo acesso" }), id: a.id, expectedUpdatedAt: moved.updatedAt });
    expect(stay.name).toBe("Mesmo acesso");
  });

  it("sem mudança real: não grava, não audita e não mexe na data", async () => {
    const a = await create({ url: "https://x.local" });
    const same = await updateAccess(db, ids.admin, { ...input({ url: "https://x.local" }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect(same.updatedAt.getTime()).toBe(a.updatedAt.getTime());
    expect(await events(a.id)).toHaveLength(1);
  });

  it("bloqueio otimista: quem salvou com a tela desatualizada recebe CONFLITO", async () => {
    const a = await create();
    await updateAccess(db, ids.admin, { ...input({ name: "Primeiro" }), id: a.id, expectedUpdatedAt: a.updatedAt });
    expect(await code(updateAccess(db, ids.admin, { ...input({ name: "Segundo" }), id: a.id, expectedUpdatedAt: a.updatedAt }))).toBe("CONFLITO");
    expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).name).toBe("Primeiro");
    expect(await events(a.id).then((list) => list.filter((e) => e.type === "ACESSO_NEGADO"))).toHaveLength(0);
  });

  it("acesso arquivado não é editado; acesso inexistente e técnico são negados e auditados", async () => {
    const a = await create();
    expect(await code(updateAccess(db, ids.tech, { ...input({ name: "Hack" }), id: a.id, expectedUpdatedAt: a.updatedAt }))).toBe("SEM_PERMISSAO");
    expect(await code(updateAccess(db, ids.admin, { ...input(), id: 999_999, expectedUpdatedAt: a.updatedAt }))).toBe("ACESSO_INEXISTENTE");
    const denied = (await events()).filter((e) => e.type === "ACESSO_NEGADO").map((e) => [e.reason, e.actorId, e.accessId]);
    expect(denied).toEqual([["SEM_PERMISSAO", ids.tech, a.id], ["ACESSO_INEXISTENTE", ids.admin, null]]);
    const archived = await archiveAccess(db, ids.admin, { id: a.id });
    expect(await code(updateAccess(db, ids.admin, { ...input({ name: "Novo" }), id: a.id, expectedUpdatedAt: archived.updatedAt }))).toBe("CONFLITO");
  });

  it("senha digitada no formulário de edição nunca vai para o acesso", async () => {
    const a = await create();
    await updateAccess(db, ids.admin, { ...input({ name: "Com campo extra" }), secret: PASSWORD, password: PASSWORD, id: a.id, expectedUpdatedAt: a.updatedAt } as never);
    expect(await db.accessSecret.count()).toBe(0);
    expect(JSON.stringify(await db.access.findMany())).not.toContain(PASSWORD);
  });
});

describe("arquivar e reativar", () => {
  it("arquiva com data e autor, audita, e a senha guardada continua", async () => {
    const a = await create({}, PASSWORD);
    const now = new Date("2026-12-09T10:00:00Z");
    const done = await archiveAccess(db, ids.admin, { id: a.id, expectedUpdatedAt: a.updatedAt }, { now });
    expect(done).toMatchObject({ status: "ARQUIVADO", archivedById: ids.admin, updatedById: ids.admin });
    expect(done.archivedAt?.getTime()).toBe(now.getTime());
    expect(await db.accessSecret.count({ where: { accessId: a.id } })).toBe(1);
    expect((await events(a.id)).at(-1)!.type).toBe("ARQUIVADO");
    expect(await code(archiveAccess(db, ids.admin, { id: a.id }))).toBe("CONFLITO");
  });

  it("reativa limpando os campos de arquivamento; reativar acesso ativo é recusado", async () => {
    const a = await create();
    expect(await code(reactivateAccess(db, ids.admin, { id: a.id }))).toBe("CONFLITO");
    await archiveAccess(db, ids.admin, { id: a.id });
    const back = await reactivateAccess(db, ids.admin, { id: a.id });
    expect(back).toMatchObject({ status: "ATIVO", archivedAt: null, archivedById: null });
    expect((await events(a.id)).map((e) => e.type)).toEqual(["CRIADO", "ARQUIVADO", "REATIVADO"]);
  });

  it("técnico não arquiva nem reativa; bloqueio otimista vale também aqui", async () => {
    const a = await create();
    expect(await code(archiveAccess(db, ids.tech, { id: a.id }))).toBe("SEM_PERMISSAO");
    expect(await code(archiveAccess(db, ids.admin, { id: a.id, expectedUpdatedAt: new Date(2000, 0, 1) }))).toBe("CONFLITO");
    await archiveAccess(db, ids.admin, { id: a.id });
    expect(await code(reactivateAccess(db, ids.tech, { id: a.id }))).toBe("SEM_PERMISSAO");
  });
});

describe("senha guardada", () => {
  it("define, troca (cifrado novo, mesmo registro) e audita SENHA_DEFINIDA e SENHA_ALTERADA", async () => {
    const a = await create();
    expect(await setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD })).toEqual({ accessId: a.id, replaced: false });
    const first = await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } });
    expect(await setAccessSecret(db, ids.admin, { id: a.id, secret: OTHER_PASSWORD })).toEqual({ accessId: a.id, replaced: true });
    const second = await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } });
    expect(second.encrypted).not.toBe(first.encrypted);
    expect(second.updatedAt.getTime()).toBeGreaterThanOrEqual(first.updatedAt.getTime());
    const ctx = await assertVaultAllowed(db);
    expect(decryptSecret(second.encrypted, ctx, a.id, SECRET_FIELD)).toBe(OTHER_PASSWORD);
    expect(await db.accessSecret.count()).toBe(1);
    expect((await events(a.id)).map((e) => e.type)).toEqual(["CRIADO", "SENHA_DEFINIDA", "SENHA_ALTERADA"]);
  });

  it("a mesma senha duas vezes gera cifrados diferentes (IV novo)", async () => {
    const a = await create({}, PASSWORD);
    const before = (await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted;
    await setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD });
    expect((await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted).not.toBe(before);
  });

  it("acesso arquivado não recebe senha; técnico e acesso inexistente são negados", async () => {
    const a = await create();
    expect(await code(setAccessSecret(db, ids.tech, { id: a.id, secret: PASSWORD }))).toBe("SEM_PERMISSAO");
    expect(await code(setAccessSecret(db, ids.admin, { id: 999_999, secret: PASSWORD }))).toBe("ACESSO_INEXISTENTE");
    await archiveAccess(db, ids.admin, { id: a.id });
    expect(await code(setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD }))).toBe("CONFLITO");
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("senha vazia ou inválida é recusada sem mexer na senha atual", async () => {
    const a = await create({}, PASSWORD);
    const before = (await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted;
    for (const bad of ["", "x".repeat(4097), "a\u0000b"]) expect(await code(setAccessSecret(db, ids.admin, { id: a.id, secret: bad }))).toBe("DADOS_INVALIDOS");
    expect((await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted).toBe(before);
  });

  it("aceita senha de 4096 bytes e com acentos e emoji", async () => {
    const a = await create();
    await setAccessSecret(db, ids.admin, { id: a.id, secret: "x".repeat(4096) });
    const unicode = "Sénha-çã-😀-日本";
    await setAccessSecret(db, ids.admin, { id: a.id, secret: unicode });
    const ctx = await assertVaultAllowed(db);
    expect(decryptSecret((await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted, ctx, a.id, SECRET_FIELD)).toBe(unicode);
  });

  it("apaga a senha (o acesso continua), também em acesso arquivado; sem senha dá NAO_ENCONTRADO", async () => {
    const a = await create({}, PASSWORD);
    expect(await code(clearAccessSecret(db, ids.tech, { id: a.id }))).toBe("SEM_PERMISSAO");
    await archiveAccess(db, ids.admin, { id: a.id });
    expect(await clearAccessSecret(db, ids.admin, { id: a.id })).toEqual({ accessId: a.id });
    expect(await db.accessSecret.count()).toBe(0);
    expect(await db.access.count()).toBe(1);
    expect(await code(clearAccessSecret(db, ids.admin, { id: a.id }))).toBe("NAO_ENCONTRADO");
    expect(await code(clearAccessSecret(db, ids.admin, { id: 999_999 }))).toBe("ACESSO_INEXISTENTE");
    expect((await events(a.id)).map((e) => e.type)).toEqual(["CRIADO", "SENHA_DEFINIDA", "ACESSO_NEGADO", "ARQUIVADO", "SENHA_APAGADA"]);
  });
});

describe("nada de segredo fora do cofre", () => {
  it("nem a senha, nem o cifrado aparecem em eventos, acessos ou categorias", async () => {
    const a = await create({ description: "Painel fictício" }, PASSWORD);
    await setAccessSecret(db, ids.admin, { id: a.id, secret: OTHER_PASSWORD });
    const cipher = (await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true, accessId: true, updatedById: true, updatedAt: true } })).encrypted;
    await archiveAccess(db, ids.admin, { id: a.id });
    await reactivateAccess(db, ids.admin, { id: a.id });
    await clearAccessSecret(db, ids.admin, { id: a.id });
    const everywhere = JSON.stringify([await db.accessEvent.findMany(), await db.access.findMany(), await db.accessCategory.findMany()]);
    for (const secret of [PASSWORD, OTHER_PASSWORD, cipher, cipher.split(":")[4]]) expect(everywhere).not.toContain(secret);
  });

  it("o erro bruto do banco (que mostra a linha recusada) é trocado por mensagem fixa e não vai ao log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await create();
    const marker = "SEGREDO-NO-ERRO-DO-BANCO";
    let raw: unknown;
    try {
      await db.accessSecret.create({ data: { accessId: a.id, encrypted: marker, updatedById: ids.admin } }); // mesmo caminho do service (ORM)
    } catch (e) {
      raw = e;
    }
    expect(String((raw as Error).message)).toContain(marker); // prova de que o erro original vazaria
    const safe = toAccessError(raw);
    expect(safe).toMatchObject({ code: "FALHA_GRAVACAO", message: "Não foi possível concluir a operação. Tente de novo." });
    expect(safe.message + JSON.stringify(log.mock.calls)).not.toContain(marker);
    expect(log).toHaveBeenCalledTimes(1);
    expect(Object.keys(log.mock.calls[0][1] as object).sort()).toEqual(["code", "name"]);
  });

  it("erro qualquer vira mensagem fixa e o log leva só nome e código", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const err = Object.assign(new Error(`falha com ${PASSWORD}`), { code: "XX999" });
    const safe = toAccessError(err);
    expect(safe.message).not.toContain(PASSWORD);
    expect(JSON.stringify(log.mock.calls)).not.toContain(PASSWORD);
    expect(log.mock.calls[0][1]).toEqual({ name: "Error", code: "XX999" });
  });
});

describe("corridas", () => {
  it("arquivar e definir senha ao mesmo tempo: ou a senha entra antes, ou é recusada; nunca impasse nem erro bruto", async () => {
    for (let round = 0; round < 6; round++) {
      const a = await create({ name: `Corrida ${round}` });
      const [archived, set] = await Promise.allSettled([archiveAccess(db, ids.admin, { id: a.id }), setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD })]);
      expect(archived.status).toBe("fulfilled");
      // Só a recusa "acesso arquivado": um impasse viraria P2034/CONFLITO com outra mensagem e falharia aqui.
      if (set.status === "rejected") expect(set.reason).toMatchObject({ code: "CONFLITO", message: "Reative o acesso antes de guardar uma senha." });
      expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ARQUIVADO");
    }
  });

  it("duas trocas de senha simultâneas: as duas valem, uma depois da outra, com uma só linha", async () => {
    const a = await create();
    const results = await Promise.all([setAccessSecret(db, ids.admin, { id: a.id, secret: PASSWORD }), setAccessSecret(db, ids.admin, { id: a.id, secret: OTHER_PASSWORD })]);
    expect(results.filter((r) => r.replaced)).toHaveLength(1);
    expect(await db.accessSecret.count()).toBe(1);
    expect((await events(a.id)).map((e) => e.type).sort()).toEqual(["CRIADO", "SENHA_ALTERADA", "SENHA_DEFINIDA"]);
  });

  it("duas edições com a mesma tela: uma vale e a outra recebe CONFLITO", async () => {
    const a = await create();
    const edit = (name: string) => updateAccess(db, ids.admin, { ...input({ name }), id: a.id, expectedUpdatedAt: a.updatedAt });
    const results = await Promise.allSettled([edit("Primeira"), edit("Segunda")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "CONFLITO" });
  });
});

describe("ordem das verificações e auditoria de negados", () => {
  const request = () => ({ ...input({ name: "Qualquer" }), expectedUpdatedAt: new Date() });

  it("quem não pode escrever recebe a MESMA resposta para id que existe e id que não existe", async () => {
    const open = await create();
    const restricted = await create({ name: "Só admin", visibility: "SOMENTE_ADMIN" });
    const answers: string[] = [];
    for (const actor of [ids.tech, ids.requester]) {
      for (const id of [open.id, restricted.id, 999_999]) {
        const e = await rejection(updateAccess(db, actor, { ...request(), id }));
        answers.push(`${e.code}|${e.message}`);
        const s = await rejection(setAccessSecret(db, actor, { id, secret: PASSWORD }));
        answers.push(`${s.code}|${s.message}`);
        const a = await rejection(archiveAccess(db, actor, { id }));
        answers.push(`${a.code}|${a.message}`);
      }
    }
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toMatch(/^SEM_PERMISSAO\|/);
  });

  it("usuário inexistente e id de acesso inexistente: a tentativa negada é gravada (antes se perdia pela chave estrangeira)", async () => {
    expect(await code(setAccessSecret(db, 999_998, { id: 999_999, secret: PASSWORD }))).toBe("USUARIO_INVALIDO");
    const [e] = await events();
    expect(e).toMatchObject({ type: "ACESSO_NEGADO", reason: "USUARIO_INVALIDO", actorId: null, accessId: null });
  });

  it("usuário inativo: a tentativa negada leva o id dele e o do acesso", async () => {
    const a = await create();
    await db.user.update({ where: { id: ids.tech }, data: { active: false } });
    expect(await code(archiveAccess(db, ids.tech, { id: a.id }))).toBe("USUARIO_INVALIDO");
    const denied = (await events()).filter((e) => e.type === "ACESSO_NEGADO");
    expect(denied.map((e) => [e.reason, e.actorId, e.accessId])).toEqual([["USUARIO_INVALIDO", ids.tech, a.id]]);
  });

  it("limite de tentativas negadas: a tabela é permanente, então passou do limite só entra UM aviso e o resto é só erro", async () => {
    const total = MAX_DENIALS_PER_WINDOW + 8;
    for (let i = 0; i < total; i++) expect(await code(createAccess(db, ids.tech, input()))).toBe("SEM_PERMISSAO");
    const denied = await db.accessEvent.findMany({ where: { type: "ACESSO_NEGADO", actorId: ids.tech } });
    expect(denied).toHaveLength(MAX_DENIALS_PER_WINDOW + 1);
    expect(denied.filter((e) => e.reason === "LIMITE_EXCEDIDO")).toHaveLength(1);
    // outra pessoa não é afetada pelo limite do técnico
    expect(await code(createAccess(db, ids.requester, input()))).toBe("SEM_PERMISSAO");
    expect(await db.accessEvent.count({ where: { actorId: ids.requester } })).toBe(1);
  });

  it("id de acesso inválido é recusado sem tocar no banco nem sujar o log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const bad of [0, -1, 1.5, 3_000_000_000, Number.NaN, "5" as never]) {
      expect(await code(archiveAccess(db, ids.admin, { id: bad }))).toBe("DADOS_INVALIDOS");
      expect(await code(setAccessSecret(db, ids.admin, { id: bad, secret: PASSWORD }))).toBe("DADOS_INVALIDOS");
      expect(await code(clearAccessSecret(db, ids.admin, { id: bad }))).toBe("DADOS_INVALIDOS");
      expect(await code(updateAccess(db, ids.admin, { ...request(), id: bad }))).toBe("DADOS_INVALIDOS");
    }
    expect(log).not.toHaveBeenCalled();
    expect(await events()).toHaveLength(0);
  });

  it("editar exige a data de atualização lida pela tela", async () => {
    const a = await create();
    const e = await rejection(updateAccess(db, ids.admin, { ...input({ name: "Sem data" }), id: a.id } as never));
    expect(e.code).toBe("DADOS_INVALIDOS");
    expect((await db.access.findUniqueOrThrow({ where: { id: a.id } })).name).toBe("Painel do roteador");
  });

  it("categoria desativada ao mesmo tempo do cadastro: o cadastro ESPERA a desativação terminar e é recusado", async () => {
    const category = await createAccessCategory(db, ids.admin, { name: "Em mudança", active: "on" });
    const other = createTestDb();
    try {
      let started!: () => void;
      let release!: () => void;
      const ready = new Promise<void>((resolve) => (started = resolve));
      const hold = new Promise<void>((resolve) => (release = resolve));
      const deactivating = other.$transaction(async (tx) => {
        await tx.accessCategory.update({ where: { id: category.id }, data: { active: false } });
        started(); // a linha já está travada: só agora o cadastro começa (sem depender de tempo)
        await hold;
      });
      await ready;
      const creating = createAccess(db, ids.admin, input({ categoryId: category.id }));
      let settled = false;
      creating.then(() => (settled = true), () => (settled = true));
      await new Promise((r) => setTimeout(r, 600));
      expect(settled).toBe(false); // prova de que esperou a trava (FOR SHARE)
      release();
      await deactivating;
      expect(await rejection(creating)).toMatchObject({ code: "DADOS_INVALIDOS", field: "categoryId" });
      expect(await db.access.count()).toBe(0);
    } finally {
      await other.$disconnect();
    }
  });
});

describe("atomicidade", () => {
  it("se a gravação da senha falha DEPOIS de criar o acesso, nada fica: nem acesso, nem evento, nem senha", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION zz_falha_teste() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'falha-forcada-no-teste'; END; $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe(`CREATE TRIGGER zz_falha_teste BEFORE INSERT ON acesso_segredos FOR EACH ROW EXECUTE FUNCTION zz_falha_teste()`);
    try {
      const e = await rejection(create({ name: "Não pode sobrar" }, PASSWORD));
      expect(e.code).toBe("FALHA_GRAVACAO");
      expect(e.message).not.toMatch(/falha-forcada|zz_falha/);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/falha-forcada|zz_falha/);
      expect(await db.access.count()).toBe(0);
      expect(await db.accessEvent.count()).toBe(0);
      expect(await db.accessSecret.count()).toBe(0);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS zz_falha_teste ON acesso_segredos`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS zz_falha_teste()`);
    }
  });
});
