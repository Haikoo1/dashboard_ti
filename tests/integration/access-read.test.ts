// Consulta segura do cofre no banco de TESTES: lista, detalhe (CONSULTADO), revelar, copiar e
// histórico. Permissões, trava de identidade, limites, vazamento e adulteração. Só dados fictícios.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError, COPY_LIMIT, HISTORY_PAGE_SIZE, LIST_PAGE_SIZE, REVEAL_LIMIT, type AccessErrorCode } from "@/modules/access/domain/rules";
import { listAccessHistory } from "@/modules/access/queries/history";
import { listAccessCategories, listAccesses } from "@/modules/access/queries/accesses";
import { archiveAccess, createAccess } from "@/modules/access/service/access-service";
import { revealSecret, recordSecretCopy } from "@/modules/access/service/reveal-service";
import { clearAccessSecret, setAccessSecret } from "@/modules/access/service/secret-service";
import { openAccess } from "@/modules/access/service/view-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const KEY = Buffer.alloc(32, 11).toString("base64");
const PASSWORD = "Fict1cia-Revelada#2026";
const SECOND = "Segunda-Fict1cia#77";
const NOTE_MARKER = "MARCADOR-SO-NAS-OBSERVACOES";

beforeAll(() => {
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

let ids: { admin: number; tech: number; requester: number; category: number; other: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Solicitante", "SOLICITANTE"),
    category: (await db.accessCategory.create({ data: { name: "Servidores", sortOrder: 1 } })).id,
    other: (await db.accessCategory.create({ data: { name: "Redes", sortOrder: 2 } })).id,
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
  vi.restoreAllMocks();
});

const make = (extra: Record<string, unknown> = {}, secret?: string) =>
  createAccess(db, ids.admin, { name: "Painel do roteador", categoryId: ids.category, ...extra }, { secret });
const events = (where: Record<string, unknown> = {}) => db.accessEvent.findMany({ where, orderBy: { id: "asc" } });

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
const cipherOf = async (accessId: number) => (await db.accessSecret.findUniqueOrThrow({ where: { accessId }, select: { encrypted: true } })).encrypted;

describe("lista", () => {
  it("administrador vê tudo; técnico só 'Equipe de TI'; solicitante não usa o cofre", async () => {
    await make({ name: "Aberto" });
    await make({ name: "Só admin", visibility: "SOMENTE_ADMIN" });
    expect((await listAccesses(db, ids.admin)).items.map((a) => a.name)).toEqual(["Aberto", "Só admin"]);
    expect((await listAccesses(db, ids.tech)).items.map((a) => a.name)).toEqual(["Aberto"]);
    expect(await code(listAccesses(db, ids.requester))).toBe("SEM_PERMISSAO");
    expect(await code(listAccesses(db, 999_999))).toBe("USUARIO_INVALIDO");
  });

  it("não traz observações nem nenhum campo de senha; só se existe senha e quando foi trocada", async () => {
    const a = await make({ notes: NOTE_MARKER }, PASSWORD);
    await make({ name: "Sem senha" });
    const page = await listAccesses(db, ids.admin);
    const item = page.items.find((i) => i.id === a.id)!;
    expect(item).toMatchObject({ hasSecret: true, category: { name: "Servidores" } });
    expect(item.secretUpdatedAt).toBeInstanceOf(Date);
    expect(page.items.find((i) => i.name === "Sem senha")).toMatchObject({ hasSecret: false, secretUpdatedAt: null });
    expect(Object.keys(item).filter((k) => !["hasSecret", "secretUpdatedAt"].includes(k) && /notes|senh|secret|passw|encrypt|cipher/i.test(k))).toEqual([]);
    const text = JSON.stringify(page);
    for (const leak of [PASSWORD, await cipherOf(a.id), NOTE_MARKER]) expect(text).not.toContain(leak);
  });

  it("busca por palavras em nome, endereço, usuário e descrição, sem olhar as observações", async () => {
    await make({ name: "Roteador da matriz", url: "https://matriz.local", username: "suporte", description: "Painel Wi-Fi", notes: NOTE_MARKER });
    await make({ name: "Servidor de arquivos", url: "smb://arquivos.local" });
    const search = async (q: string) => (await listAccesses(db, ids.admin, { q })).items.map((a) => a.name);
    expect(await search("roteador")).toEqual(["Roteador da matriz"]);
    expect(await search("ROTEADOR wi-fi")).toEqual(["Roteador da matriz"]);
    expect(await search("arquivos.local")).toEqual(["Servidor de arquivos"]);
    expect(await search("suporte")).toEqual(["Roteador da matriz"]);
    expect(await search("roteador arquivos")).toEqual([]);
    expect(await search(NOTE_MARKER)).toEqual([]);
    expect(await search("100%_")).toEqual([]); // curinga do LIKE não vira "tudo"
  });

  it("filtra por categoria e por situação (padrão: só ativos); arquivado sai da lista comum", async () => {
    await make({ name: "Ativo" });
    await make({ name: "Em redes", categoryId: ids.other });
    const old = await make({ name: "Antigo" });
    await archiveAccess(db, ids.admin, { id: old.id });
    expect((await listAccesses(db, ids.admin)).items.map((i) => i.name)).toEqual(["Ativo", "Em redes"]);
    expect((await listAccesses(db, ids.admin, { categoryId: ids.other })).items.map((i) => i.name)).toEqual(["Em redes"]);
    expect((await listAccesses(db, ids.admin, { status: "ARQUIVADO" })).items.map((i) => i.name)).toEqual(["Antigo"]);
    expect((await listAccesses(db, ids.tech, { status: "ARQUIVADO" })).items.map((i) => i.name)).toEqual(["Antigo"]);
  });

  it("pagina de 25 em 25 com total", async () => {
    for (let i = 0; i < LIST_PAGE_SIZE + 2; i++) await make({ name: `Acesso ${String(i).padStart(2, "0")}` });
    const first = await listAccesses(db, ids.admin);
    expect(first).toMatchObject({ total: LIST_PAGE_SIZE + 2, page: 1, pageSize: LIST_PAGE_SIZE });
    expect(first.items).toHaveLength(LIST_PAGE_SIZE);
    const second = await listAccesses(db, ids.admin, { page: "2" });
    expect(second.items.map((i) => i.name)).toEqual(["Acesso 25", "Acesso 26"]);
    expect((await listAccesses(db, ids.admin, { page: 9 })).items).toEqual([]);
  });

  it("filtros inválidos viram erro de dados, sem tocar no banco de acessos", async () => {
    for (const bad of [{ page: 0 }, { page: "x" }, { page: 99_999 }, { status: "APAGADO" }, { categoryId: -3 }, { categoryId: "abc" }, { q: "x".repeat(101) }]) {
      expect(await code(listAccesses(db, ids.admin, bad as never))).toBe("DADOS_INVALIDOS");
    }
  });

  it("lista de categorias: com contagem; ativas para o formulário; só equipe de TI", async () => {
    await db.accessCategory.update({ where: { id: ids.other }, data: { active: false } });
    await make();
    expect((await listAccessCategories(db, ids.tech)).map((c) => [c.name, c._count.accesses, c.active])).toEqual([["Servidores", 1, true], ["Redes", 0, false]]);
    expect((await listAccessCategories(db, ids.admin, true)).map((c) => c.name)).toEqual(["Servidores"]);
    expect(await code(listAccessCategories(db, ids.requester))).toBe("SEM_PERMISSAO");
  });
});

describe("abrir o detalhe (D5: grava CONSULTADO)", () => {
  it("devolve os dados, as pessoas e os metadados da senha, e registra a consulta", async () => {
    const a = await make({ notes: "Observação fictícia", url: "https://x.local" }, PASSWORD);
    const detail = await openAccess(db, ids.tech, { id: a.id });
    expect(detail).toMatchObject({ id: a.id, name: "Painel do roteador", notes: "Observação fictícia", hasSecret: true, createdBy: { name: "Admin" }, category: { name: "Servidores" }, secretUpdatedBy: { name: "Admin" }, archivedBy: null });
    expect(detail.secretUpdatedAt).toBeInstanceOf(Date);
    expect(Object.keys(detail).filter((k) => /^(secret|password|encrypted|cipher)$/i.test(k))).toEqual([]);
    const text = JSON.stringify(detail);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(await cipherOf(a.id));
    expect((await events({ type: "CONSULTADO" })).map((e) => [e.actorId, e.accessId])).toEqual([[ids.tech, a.id]]);
  });

  it("abrir de novo logo em seguida não gera outro evento; outra pessoa gera o dela", async () => {
    const a = await make();
    await openAccess(db, ids.tech, { id: a.id });
    await openAccess(db, ids.tech, { id: a.id });
    await openAccess(db, ids.admin, { id: a.id });
    expect((await events({ type: "CONSULTADO" })).map((e) => e.actorId)).toEqual([ids.tech, ids.admin]);
  });

  it("acesso arquivado ainda abre (para consulta e reativação)", async () => {
    const a = await make();
    await archiveAccess(db, ids.admin, { id: a.id });
    expect(await openAccess(db, ids.admin, { id: a.id })).toMatchObject({ status: "ARQUIVADO", archivedBy: { name: "Admin" } });
  });

  it("quem não pode ver recebe a MESMA resposta de um id que não existe; solicitante é negado antes; tudo auditado", async () => {
    const hidden = await make({ name: "Só admin", visibility: "SOMENTE_ADMIN" });
    const missing = await rejection(openAccess(db, ids.tech, { id: 999_999 }));
    const forbidden = await rejection(openAccess(db, ids.tech, { id: hidden.id }));
    expect([forbidden.code, forbidden.message]).toEqual([missing.code, missing.message]);
    expect(missing.code).toBe("ACESSO_INEXISTENTE");
    expect(await code(openAccess(db, ids.requester, { id: hidden.id }))).toBe("SEM_PERMISSAO");
    expect(await code(openAccess(db, ids.requester, { id: 999_999 }))).toBe("SEM_PERMISSAO");
    expect(await events({ type: "CONSULTADO" })).toHaveLength(0);
    expect((await events({ type: "ACESSO_NEGADO" })).map((e) => e.reason)).toEqual(["ACESSO_INEXISTENTE", "ACESSO_INEXISTENTE", "SEM_PERMISSAO", "SEM_PERMISSAO"]);
  });

  it("id inválido: erro de dados e nenhum evento", async () => {
    for (const bad of [0, -1, 1.5, 3_000_000_000, "7" as never]) expect(await code(openAccess(db, ids.admin, { id: bad }))).toBe("DADOS_INVALIDOS");
    expect(await events()).toHaveLength(0);
  });
});

describe("revelar a senha", () => {
  it("administrador e técnico (acesso da equipe de TI) recebem a senha certa e o evento fica sem valor", async () => {
    const a = await make({}, PASSWORD);
    expect(await revealSecret(db, ids.tech, { id: a.id })).toEqual({ accessId: a.id, secret: PASSWORD });
    expect(await revealSecret(db, ids.admin, { id: a.id })).toEqual({ accessId: a.id, secret: PASSWORD });
    const revealed = await events({ type: "SENHA_REVELADA" });
    expect(revealed.map((e) => [e.actorId, e.accessId, e.changes, e.reason])).toEqual([[ids.tech, a.id, null, null], [ids.admin, a.id, null, null]]);
    expect(JSON.stringify(await db.accessEvent.findMany())).not.toContain(PASSWORD);
  });

  it("depois de trocar a senha, revela a nova; depois de apagar, não há o que revelar", async () => {
    const a = await make({}, PASSWORD);
    await setAccessSecret(db, ids.admin, { id: a.id, secret: SECOND });
    expect((await revealSecret(db, ids.admin, { id: a.id })).secret).toBe(SECOND);
    await clearAccessSecret(db, ids.admin, { id: a.id });
    expect(await code(revealSecret(db, ids.admin, { id: a.id }))).toBe("NAO_ENCONTRADO");
  });

  it("técnico não revela acesso 'Somente administradores' (resposta igual à de inexistente); solicitante é negado", async () => {
    const hidden = await make({ visibility: "SOMENTE_ADMIN" }, PASSWORD);
    const forbidden = await rejection(revealSecret(db, ids.tech, { id: hidden.id }));
    const missing = await rejection(revealSecret(db, ids.tech, { id: 999_999 }));
    expect([forbidden.code, forbidden.message]).toEqual([missing.code, missing.message]);
    expect(await code(revealSecret(db, ids.requester, { id: hidden.id }))).toBe("SEM_PERMISSAO");
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(0);
  });

  it("acesso arquivado não revela; sem senha guardada dá NAO_ENCONTRADO; nada é gravado nas falhas", async () => {
    const withSecret = await make({ name: "Com senha" }, PASSWORD);
    const without = await make({ name: "Sem senha" });
    expect(await code(revealSecret(db, ids.admin, { id: without.id }))).toBe("NAO_ENCONTRADO");
    await archiveAccess(db, ids.admin, { id: withSecret.id });
    expect(await code(revealSecret(db, ids.admin, { id: withSecret.id }))).toBe("CONFLITO");
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(0);
  });

  it("banco REAL (sem autenticação confiável): não revela, audita COFRE_FECHADO e a mensagem não tem senha", async () => {
    const a = await make({}, PASSWORD);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const e = await rejection(revealSecret(db, ids.admin, { id: a.id }));
    expect(e.code).toBe("COFRE_FECHADO");
    expect(e.message).toMatch(/entrar no sistema/);
    expect(e.message).not.toContain(PASSWORD);
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(0);
    expect((await events({ type: "ACESSO_NEGADO" })).map((x) => [x.reason, x.accessId])).toEqual([["COFRE_FECHADO", a.id]]);
  });

  it("chave ausente: não revela e não vaza", async () => {
    const a = await make({}, PASSWORD);
    vi.stubEnv("ACESSOS_CHAVE_TESTE", "");
    const e = await rejection(revealSecret(db, ids.admin, { id: a.id }));
    expect(e.code).toBe("COFRE_FECHADO");
    expect(e.message).not.toContain(PASSWORD);
  });

  it("cifrado copiado de OUTRO acesso não abre (preso ao registro): FALHA_COFRE, sem evento e sem vazar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await make({ name: "Acesso A" }, PASSWORD);
    const b = await make({ name: "Acesso B" }, SECOND);
    await db.accessSecret.update({ where: { accessId: b.id }, data: { encrypted: await cipherOf(a.id) } });
    const e = await rejection(revealSecret(db, ids.admin, { id: b.id }));
    expect(e).toMatchObject({ code: "FALHA_COFRE" });
    expect(e.message + JSON.stringify(log.mock.calls)).not.toContain(PASSWORD);
    expect(Object.keys(log.mock.calls[0][1] as object).sort()).toEqual(["code", "name"]);
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(0);
    expect(await events({ type: "ACESSO_NEGADO" })).toHaveLength(0); // falha do cofre não é tentativa negada
  });

  it("cifrado adulterado não abre", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await make({}, PASSWORD);
    const cipher = await cipherOf(a.id);
    const last = cipher.slice(-1);
    await db.accessSecret.update({ where: { accessId: a.id }, data: { encrypted: cipher.slice(0, -1) + (last === "A" ? "B" : "A") } });
    expect(await code(revealSecret(db, ids.admin, { id: a.id }))).toBe("FALHA_COFRE");
  });

  it(`limite: ${REVEAL_LIMIT.max} revelações por minuto; a seguinte é recusada, sem senha e sem evento novo`, async () => {
    const a = await make({}, PASSWORD);
    for (let i = 0; i < REVEAL_LIMIT.max; i++) expect((await revealSecret(db, ids.tech, { id: a.id })).secret).toBe(PASSWORD);
    const e = await rejection(revealSecret(db, ids.tech, { id: a.id }));
    expect(e.code).toBe("LIMITE_EXCEDIDO");
    expect(e.message).not.toContain(PASSWORD);
    expect(await events({ type: "SENHA_REVELADA", actorId: ids.tech })).toHaveLength(REVEAL_LIMIT.max);
    expect((await events({ type: "ACESSO_NEGADO", actorId: ids.tech })).map((x) => x.reason)).toEqual(["LIMITE_EXCEDIDO"]);
    // o limite é por pessoa
    expect((await revealSecret(db, ids.admin, { id: a.id })).secret).toBe(PASSWORD);
  });

  it("o limite vale exato mesmo com pedidos ao mesmo tempo", async () => {
    const a = await make({}, PASSWORD);
    const total = REVEAL_LIMIT.max + 5;
    const results = await Promise.allSettled(Array.from({ length: total }, () => revealSecret(db, ids.admin, { id: a.id })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(REVEAL_LIMIT.max);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "LIMITE_EXCEDIDO" });
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(REVEAL_LIMIT.max);
  });

  it("se o registro da revelação falhar, a senha NÃO é entregue", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await make({}, PASSWORD);
    await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION zz_sem_evento() RETURNS trigger AS $$ BEGIN IF NEW.tipo = 'SENHA_REVELADA' THEN RAISE EXCEPTION 'falha-forcada'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe(`CREATE TRIGGER zz_sem_evento BEFORE INSERT ON acesso_eventos FOR EACH ROW EXECUTE FUNCTION zz_sem_evento()`);
    try {
      const outcome = await revealSecret(db, ids.admin, { id: a.id }).then((v) => v, (e: unknown) => e);
      expect(outcome).toBeInstanceOf(AccessError);
      expect(JSON.stringify(outcome)).not.toContain(PASSWORD);
      expect((outcome as AccessError).message).not.toContain(PASSWORD);
      expect((outcome as AccessError).code).toBe("FALHA_GRAVACAO");
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS zz_sem_evento ON acesso_eventos`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS zz_sem_evento()`);
    }
  });
});

describe("registrar a cópia", () => {
  it("grava SENHA_COPIADA para quem pode ver; sem senha ou arquivado, não", async () => {
    const a = await make({}, PASSWORD);
    const none = await make({ name: "Sem senha" });
    expect(await recordSecretCopy(db, ids.tech, { id: a.id })).toEqual({ accessId: a.id });
    expect((await events({ type: "SENHA_COPIADA" })).map((e) => [e.actorId, e.accessId])).toEqual([[ids.tech, a.id]]);
    expect(await code(recordSecretCopy(db, ids.tech, { id: none.id }))).toBe("NAO_ENCONTRADO");
    await archiveAccess(db, ids.admin, { id: a.id });
    expect(await code(recordSecretCopy(db, ids.tech, { id: a.id }))).toBe("CONFLITO");
    expect(await events({ type: "SENHA_COPIADA" })).toHaveLength(1);
  });

  it("técnico em acesso 'Somente administradores' e solicitante são negados", async () => {
    const hidden = await make({ visibility: "SOMENTE_ADMIN" }, PASSWORD);
    expect(await code(recordSecretCopy(db, ids.tech, { id: hidden.id }))).toBe("ACESSO_INEXISTENTE");
    expect(await code(recordSecretCopy(db, ids.requester, { id: hidden.id }))).toBe("SEM_PERMISSAO");
    expect(await events({ type: "SENHA_COPIADA" })).toHaveLength(0);
  });

  it(`limite de ${COPY_LIMIT.max} cópias por minuto`, async () => {
    const a = await make({}, PASSWORD);
    for (let i = 0; i < COPY_LIMIT.max; i++) await recordSecretCopy(db, ids.tech, { id: a.id });
    expect(await code(recordSecretCopy(db, ids.tech, { id: a.id }))).toBe("LIMITE_EXCEDIDO");
    expect(await events({ type: "SENHA_COPIADA" })).toHaveLength(COPY_LIMIT.max);
  });

  it("no banco real não registra cópia", async () => {
    const a = await make({}, PASSWORD);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    expect(await code(recordSecretCopy(db, ids.admin, { id: a.id }))).toBe("COFRE_FECHADO");
  });
});

describe("histórico (somente administrador)", () => {
  it("lista do mais novo para o mais antigo, com quem fez, o acesso, os campos e o motivo", async () => {
    const a = await make({ name: "Roteador" }, PASSWORD);
    await openAccess(db, ids.tech, { id: a.id });
    await revealSecret(db, ids.tech, { id: a.id });
    await code(openAccess(db, ids.requester, { id: a.id }));
    const page = await listAccessHistory(db, ids.admin);
    expect(page.nextCursor).toBeNull();
    expect(page.items.map((e) => e.type)).toEqual(["ACESSO_NEGADO", "SENHA_REVELADA", "CONSULTADO", "SENHA_DEFINIDA", "CRIADO"]);
    expect(page.items[0]).toMatchObject({ reason: "SEM_PERMISSAO", actor: { name: "Solicitante" }, access: { name: "Roteador" }, changes: null });
    expect(page.items[1]).toMatchObject({ actor: { name: "Tecnico" }, access: { name: "Roteador" } });
    const text = JSON.stringify(page);
    for (const leak of [PASSWORD, await cipherOf(a.id)]) expect(text).not.toContain(leak);
  });

  it("mostra os NOMES dos campos alterados na edição, nunca os valores", async () => {
    const { updateAccess } = await import("@/modules/access/service/access-service");
    const a = await make({ name: "Antes" });
    await updateAccess(db, ids.admin, { id: a.id, name: "Depois", categoryId: ids.category, expectedUpdatedAt: a.updatedAt });
    const edited = (await listAccessHistory(db, ids.admin, { type: "EDITADO" })).items;
    expect(edited).toHaveLength(1);
    expect(edited[0].changes).toEqual(["nome"]);
    expect(JSON.stringify(edited[0].changes)).not.toMatch(/Antes|Depois/); // só o nome do campo; "access.name" é o nome atual do acesso, não um valor da alteração
  });

  it("filtra por acesso e por tipo", async () => {
    const a = await make({ name: "Acesso A" }, PASSWORD);
    const b = await make({ name: "Acesso B" });
    await revealSecret(db, ids.admin, { id: a.id });
    expect((await listAccessHistory(db, ids.admin, { accessId: b.id })).items.map((e) => e.type)).toEqual(["CRIADO"]);
    expect((await listAccessHistory(db, ids.admin, { type: "SENHA_REVELADA" })).items).toHaveLength(1);
    expect((await listAccessHistory(db, ids.admin, { accessId: String(a.id), type: "SENHA_REVELADA" })).items).toHaveLength(1);
  });

  it(`pagina por cursor de ${HISTORY_PAGE_SIZE} em ${HISTORY_PAGE_SIZE}, sem repetir nem pular`, async () => {
    const a = await make();
    await db.accessEvent.createMany({ data: Array.from({ length: HISTORY_PAGE_SIZE + 9 }, () => ({ accessId: a.id, actorId: ids.admin, type: "CONSULTADO" as const })) });
    const first = await listAccessHistory(db, ids.admin);
    expect(first.items).toHaveLength(HISTORY_PAGE_SIZE);
    expect(first.nextCursor).toBe(first.items[HISTORY_PAGE_SIZE - 1].id);
    const second = await listAccessHistory(db, ids.admin, { cursor: first.nextCursor! });
    expect(second.items).toHaveLength(10); // 9 consultas + o CRIADO
    expect(second.nextCursor).toBeNull();
    const all = [...first.items, ...second.items].map((e) => e.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual([...all].sort((x, y) => y - x));
  });

  it("técnico e solicitante não veem o histórico; filtros inválidos são recusados", async () => {
    expect(await code(listAccessHistory(db, ids.tech))).toBe("SEM_PERMISSAO");
    expect(await code(listAccessHistory(db, ids.requester))).toBe("SEM_PERMISSAO");
    for (const bad of [{ type: "APAGADO" }, { accessId: -1 }, { cursor: "x" }]) expect(await code(listAccessHistory(db, ids.admin, bad as never))).toBe("DADOS_INVALIDOS");
  });
});

describe("o que o técnico NÃO pode deduzir (acessos ocultos)", () => {
  it("contagem das categorias, total, busca e filtros do técnico ignoram os 'Somente administradores'", async () => {
    await make({ name: "Visível" });
    await make({ name: "Oculto um", visibility: "SOMENTE_ADMIN", description: "termo-secreto" });
    await make({ name: "Oculto dois", visibility: "SOMENTE_ADMIN", categoryId: ids.other });
    const gone = await make({ name: "Oculto arquivado", visibility: "SOMENTE_ADMIN", categoryId: ids.other });
    await archiveAccess(db, ids.admin, { id: gone.id });
    expect((await listAccessCategories(db, ids.tech)).map((c) => [c.name, c._count.accesses])).toEqual([["Servidores", 1], ["Redes", 0]]);
    expect((await listAccessCategories(db, ids.admin)).map((c) => [c.name, c._count.accesses])).toEqual([["Servidores", 2], ["Redes", 1]]);
    expect(await listAccesses(db, ids.tech)).toMatchObject({ total: 1 });
    expect((await listAccesses(db, ids.tech, { q: "termo-secreto" })).total).toBe(0);
    expect((await listAccesses(db, ids.tech, { categoryId: ids.other })).total).toBe(0);
    expect((await listAccesses(db, ids.tech, { status: "ARQUIVADO" })).total).toBe(0);
    expect((await listAccesses(db, ids.admin, { status: "ARQUIVADO" })).total).toBe(1);
  });
});

describe("troca de visibilidade durante a leitura (TOCTOU)", () => {
  const hold = async (accessId: number) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let locked!: () => void;
    const ready = new Promise<void>((resolve) => { locked = resolve; });
    const writer = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM acessos WHERE id = ${accessId} FOR UPDATE`;
      await tx.$executeRaw`UPDATE acessos SET visibilidade = 'SOMENTE_ADMIN'::visibilidade_acesso WHERE id = ${accessId}`;
      locked();
      await gate;
    }, { timeout: 30_000 });
    await ready;
    return { release, writer };
  };
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("revelar: se o administrador esconde o acesso no meio, o técnico NÃO recebe a senha", async () => {
    const a = await make({}, PASSWORD);
    const { release, writer } = await hold(a.id);
    const pending = rejection(revealSecret(db, ids.tech, { id: a.id }));
    await pause(400);
    release();
    await writer;
    expect((await pending).code).toBe("ACESSO_INEXISTENTE");
    expect(await events({ type: "SENHA_REVELADA" })).toHaveLength(0);
  });

  it("abrir: o técnico não recebe o detalhe nem a observação do acesso escondido no meio", async () => {
    const a = await make({ notes: NOTE_MARKER });
    const { release, writer } = await hold(a.id);
    const pending = openAccess(db, ids.tech, { id: a.id }).then((v) => JSON.stringify(v), (e: unknown) => e);
    await pause(400);
    release();
    await writer;
    const outcome = await pending;
    expect(outcome).toBeInstanceOf(AccessError);
    expect(JSON.stringify((outcome as AccessError).message)).not.toContain(NOTE_MARKER);
    expect(await events({ type: "CONSULTADO" })).toHaveLength(0);
  });
});

describe("janelas de tempo e limite por pessoa", () => {
  const old = (type: "SENHA_REVELADA" | "CONSULTADO", accessId: number, actorId: number, secondsAgo: number, n = 1) =>
    db.accessEvent.createMany({ data: Array.from({ length: n }, () => ({ accessId, actorId, type, createdAt: new Date(Date.now() - secondsAgo * 1000) })) });

  it("revelações antigas (fora da janela) não contam; as recentes sim", async () => {
    const a = await make({}, PASSWORD);
    await old("SENHA_REVELADA", a.id, ids.tech, 120, REVEAL_LIMIT.max + 5);
    expect((await revealSecret(db, ids.tech, { id: a.id })).secret).toBe(PASSWORD);
    await old("SENHA_REVELADA", a.id, ids.tech, 5, REVEAL_LIMIT.max);
    expect(await code(revealSecret(db, ids.tech, { id: a.id }))).toBe("LIMITE_EXCEDIDO");
  });

  it("o limite soma revelações de acessos DIFERENTES da mesma pessoa", async () => {
    const one = await make({ name: "Acesso um" }, PASSWORD);
    const two = await make({ name: "Acesso dois" }, SECOND);
    for (let i = 0; i < REVEAL_LIMIT.max; i++) await revealSecret(db, ids.tech, { id: i % 2 === 0 ? one.id : two.id });
    expect(await code(revealSecret(db, ids.tech, { id: one.id }))).toBe("LIMITE_EXCEDIDO");
    expect(await code(revealSecret(db, ids.tech, { id: two.id }))).toBe("LIMITE_EXCEDIDO");
  });

  it("a consulta repetida só é agrupada dentro da janela de 30 s", async () => {
    const a = await make();
    await old("CONSULTADO", a.id, ids.tech, 60);
    await openAccess(db, ids.tech, { id: a.id });
    expect(await events({ type: "CONSULTADO", actorId: ids.tech })).toHaveLength(2);
  });
});

describe("barreira no cliente: a senha cifrada não vem por padrão", () => {
  it("findMany, include e relação não trazem a coluna 'encrypted'", async () => {
    const a = await make({}, PASSWORD);
    const cipher = await cipherOf(a.id);
    const plain = await db.accessSecret.findMany();
    const viaAccess = await db.access.findUnique({ where: { id: a.id }, include: { secret: true } });
    const viaUser = await db.user.findUnique({ where: { id: ids.admin }, include: { accessSecretsSet: true } });
    for (const value of [plain, viaAccess, viaUser]) expect(JSON.stringify(value)).not.toContain(cipher);
    expect(plain[0]).not.toHaveProperty("encrypted");
  });
});
