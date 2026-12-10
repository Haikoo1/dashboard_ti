// Estrutura do cofre de acessos no banco de TESTES: regras do banco, permanência da auditoria e
// garantia de que a senha só entra cifrada. Só dados fictícios.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { encryptSecret } from "@/modules/access/domain/crypto";
import { assertVaultAllowed } from "@/modules/access/domain/identity-trust";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; category: number };

// Formato válido do cifrado (conteúdo fictício; só o formato importa para o banco).
const part = (n: number, c = "A") => c.repeat(n);
const cipher = (over: { key?: string; iv?: string; tag?: string; ct?: string } = {}) =>
  `v1:${over.key ?? "ab12cd34"}:${over.iv ?? part(16)}:${over.tag ?? part(21) + "A"}:${over.ct ?? part(30, "C")}`;
const KEYS = { ACESSOS_CHAVE_TESTE: Buffer.alloc(32, 5).toString("base64") };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = { admin: await user("Admin", "ADMIN"), tech: await user("Tecnico", "TECNICO"), category: (await db.accessCategory.create({ data: { name: "Servidores" } })).id };
});

const access = (extra: Record<string, unknown> = {}) =>
  db.access.create({ data: { name: "Painel do roteador", categoryId: ids.category, createdById: ids.admin, updatedById: ids.admin, ...extra } });
const secret = (accessId: number, encrypted: string) => db.accessSecret.create({ data: { accessId, encrypted, updatedAt: new Date(), updatedById: ids.admin } });
const event = (accessId: number | null, extra: Record<string, unknown> = {}) =>
  db.accessEvent.create({ data: { accessId, actorId: ids.admin, type: "CRIADO", ...extra } });
const archived = () => ({ status: "ARQUIVADO" as const, archivedAt: new Date(), archivedById: ids.admin });

describe("categorias", () => {
  it("nome único (sem diferença de maiúsculas e espaços) e não vazio", async () => {
    await expect(db.accessCategory.create({ data: { name: "Servidores" } })).rejects.toThrow();
    await expect(db.accessCategory.create({ data: { name: "servidores " } })).rejects.toThrow(/acesso_categorias_nome_normalizado_key/);
    await expect(db.accessCategory.create({ data: { name: "   " } })).rejects.toThrow(/acesso_categorias_nome_chk/);
  });
  it("categoria com acessos não pode ser apagada", async () => {
    await access();
    await expect(db.accessCategory.delete({ where: { id: ids.category } })).rejects.toThrow(/foreign key|acessos_categoria_id_fkey/i);
  });
});

describe("acessos", () => {
  it("nascem ativos, só para a equipe de TI e sem senha", async () => {
    const a = await access();
    expect(a).toMatchObject({ status: "ATIVO", visibility: "EQUIPE_TI", archivedAt: null });
    expect(await db.accessSecret.count({ where: { accessId: a.id } })).toBe(0);
  });

  it("a lista comum não traz senha: o cadastro nem tem coluna de senha", async () => {
    const a = await access();
    await secret(a.id, cipher());
    const row = await db.access.findFirstOrThrow({ where: { id: a.id } });
    expect(Object.keys(row).some((k) => /secret|senha|encrypted/i.test(k))).toBe(false);
  });

  it("nome e campos de texto não podem ser vazios", async () => {
    await expect(access({ name: "  " })).rejects.toThrow(/acessos_nome_chk/);
    await expect(access({ url: " " })).rejects.toThrow(/acessos_texto_chk/);
    await expect(access({ username: "" })).rejects.toThrow(/acessos_texto_chk/);
    expect(await access({ url: "10.0.0.1", username: "admin" })).toMatchObject({ url: "10.0.0.1" });
  });

  it("arquivado exige data e quem arquivou; ativo não pode ter os dois", async () => {
    await expect(access({ status: "ARQUIVADO" })).rejects.toThrow(/acessos_arquivamento_chk/);
    await expect(access({ status: "ARQUIVADO", archivedAt: new Date() })).rejects.toThrow(/acessos_arquivamento_chk/);
    await expect(access({ archivedAt: new Date(), archivedById: ids.admin })).rejects.toThrow(/acessos_arquivamento_chk/);
    expect(await access(archived())).toMatchObject({ status: "ARQUIVADO" });
  });

  it("nunca é apagado", async () => {
    const a = await access();
    await expect(db.access.delete({ where: { id: a.id } })).rejects.toThrow(/permanente/);
  });

  it("autor, data de criação e id não mudam; os demais campos mudam", async () => {
    const a = await access();
    await expect(db.access.update({ where: { id: a.id }, data: { createdById: ids.tech } })).rejects.toThrow(/Autor e data de criação/);
    await expect(db.access.update({ where: { id: a.id }, data: { createdAt: new Date(2000, 0, 1) } })).rejects.toThrow(/Autor e data de criação/);
    await expect(db.access.update({ where: { id: a.id }, data: { id: a.id + 100 } })).rejects.toThrow(/identificador/);
    expect(await db.access.update({ where: { id: a.id }, data: { name: "Outro nome", updatedById: ids.tech } })).toMatchObject({ name: "Outro nome", updatedById: ids.tech });
  });

  it("arquivado não é editado; reativar limpa os campos de arquivamento", async () => {
    const a = await access(archived());
    await expect(db.access.update({ where: { id: a.id }, data: { name: "Mudou" } })).rejects.toThrow(/arquivado não pode ser editado/);
    await expect(db.access.update({ where: { id: a.id }, data: { archivedAt: new Date() } })).rejects.toThrow(/arquivado não pode ser editado/);
    await expect(db.access.update({ where: { id: a.id }, data: { status: "ATIVO" } })).rejects.toThrow(/acessos_arquivamento_chk/);
    expect(await db.access.update({ where: { id: a.id }, data: { status: "ATIVO", archivedAt: null, archivedById: null } })).toMatchObject({ status: "ATIVO" });
  });

  it("arquivar e reativar não vêm junto com outras alterações; tocar sem mudar conteúdo vale", async () => {
    const a = await access();
    await expect(db.access.update({ where: { id: a.id }, data: { ...archived(), name: "Outro" } })).rejects.toThrow(/não pode vir junto/);
    await db.access.update({ where: { id: a.id }, data: archived() });
    await expect(db.access.update({ where: { id: a.id }, data: { name: "Outro", status: "ATIVO", archivedAt: null, archivedById: null } })).rejects.toThrow(/não pode vir junto/);
    expect(await db.access.update({ where: { id: a.id }, data: { updatedById: ids.admin } })).toMatchObject({ status: "ARQUIVADO" }); // toque sem mudança
    await expect(db.access.update({ where: { id: a.id }, data: { updatedById: ids.tech } })).rejects.toThrow(/arquivado não pode ser editado/);
  });

  it("usuário com acessos não pode ser apagado", async () => {
    await access();
    await expect(db.user.delete({ where: { id: ids.admin } })).rejects.toThrow(/foreign key/i);
  });
});

describe("senha cifrada", () => {
  it("o cifrado real do cofre é aceito, inclusive no tamanho máximo", async () => {
    const a = await access();
    const ctx = await assertVaultAllowed(db, KEYS);
    await secret(a.id, encryptSecret("Senha-Ficticia #1", ctx, a.id, "senha"));
    const b = await access({ name: "Outro" });
    const max = encryptSecret("x".repeat(4096), ctx, b.id, "senha");
    expect(max.length).toBeLessThanOrEqual(6000);
    expect(await secret(b.id, max)).toMatchObject({ accessId: b.id });
  });

  it("texto puro e formatos fora do padrão são recusados pelo banco", async () => {
    const a = await access();
    const bads = ["senha123", "Admin@2026", "v1:curto", `${cipher()}\n`, `${cipher()}$`, cipher({ key: "AB12CD34" }), cipher({ key: "ab12cd3" }), cipher({ iv: part(15) }), cipher({ iv: part(17) }), cipher({ tag: part(21) + "B" }), cipher({ tag: part(20) + "A" }), cipher({ ct: "" }), "v2" + cipher().slice(2), cipher({ ct: part(6000) })];
    for (const bad of bads) await expect(secret(a.id, bad)).rejects.toThrow(/acesso_segredos_formato_chk/);
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("caminho de atualização: trocar por texto puro é recusado; trocar pelo cifrado vale", async () => {
    const a = await access();
    await secret(a.id, cipher());
    await expect(db.accessSecret.update({ where: { accessId: a.id }, data: { encrypted: "senha-nova" } })).rejects.toThrow(/acesso_segredos_formato_chk/);
    const updated = await db.accessSecret.update({ where: { accessId: a.id }, data: { encrypted: cipher({ ct: part(40, "D") }), updatedAt: new Date() }, select: { encrypted: true } });
    expect(updated.encrypted).toContain("DDDD");
  });

  it("uma senha por acesso, só acesso ativo recebe senha e o acesso não muda", async () => {
    const a = await access();
    await secret(a.id, cipher());
    await expect(secret(a.id, cipher())).rejects.toThrow(/Unique constraint|acesso_segredos_pkey/);
    const stale = await db.accessSecret.update({ where: { accessId: a.id }, data: { updatedAt: new Date(2000, 0, 1) } });
    expect(Date.now() - stale.updatedAt.getTime()).toBeLessThan(60_000); // a data é do banco
    const b = await access({ name: "B" });
    await expect(db.accessSecret.update({ where: { accessId: a.id }, data: { accessId: b.id } })).rejects.toThrow(/movida para outro acesso/);
    const old = await access({ name: "Arquivado", ...archived() });
    await expect(secret(old.id, cipher())).rejects.toThrow(/Só acesso ativo/);
  });

  it("arquivar mantém a senha, mas ela não pode ser trocada; apagar a senha é permitido", async () => {
    const a = await access();
    await secret(a.id, cipher());
    await db.access.update({ where: { id: a.id }, data: archived() });
    await expect(db.accessSecret.update({ where: { accessId: a.id }, data: { encrypted: cipher({ ct: part(31, "E") }) } })).rejects.toThrow(/Só acesso ativo/);
    await db.accessSecret.delete({ where: { accessId: a.id } });
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("o fluxo completo do service, numa transação: criar, cifrar com o id, gravar, arquivar, reativar, trocar e apagar a senha", async () => {
    const ctx = await assertVaultAllowed(db, KEYS);
    const id = await db.$transaction(async (tx) => {
      const created = await tx.access.create({ data: { name: "Fluxo", categoryId: ids.category, createdById: ids.admin, updatedById: ids.admin } });
      await tx.accessSecret.create({ data: { accessId: created.id, encrypted: encryptSecret("Senha-1", ctx, created.id, "senha"), updatedById: ids.admin } });
      return created.id;
    });
    await db.access.update({ where: { id }, data: archived() });
    await db.access.update({ where: { id }, data: { status: "ATIVO", archivedAt: null, archivedById: null } });
    await db.accessSecret.upsert({ where: { accessId: id }, create: { accessId: id, encrypted: cipher(), updatedById: ids.tech }, update: { encrypted: encryptSecret("Senha-2", ctx, id, "senha"), updatedById: ids.tech } });
    expect(await db.accessSecret.findUniqueOrThrow({ where: { accessId: id } })).toMatchObject({ updatedById: ids.tech });
    await db.accessSecret.delete({ where: { accessId: id } });
    expect(await db.accessSecret.count()).toBe(0);
  });

  it("DELETE e INSERT não permitem falsificar a data da senha", async () => {
    const a = await access();
    await secret(a.id, cipher());
    await db.accessSecret.delete({ where: { accessId: a.id } });
    const again = await db.accessSecret.create({ data: { accessId: a.id, encrypted: cipher(), updatedAt: new Date(1999, 0, 1), updatedById: ids.admin } });
    expect(Date.now() - again.updatedAt.getTime()).toBeLessThan(60_000);
  });

  it("corrida: trocar a senha enquanto o arquivamento ainda não confirmou espera e é recusado", async () => {
    const a = await access();
    await secret(a.id, cipher());
    const other = createTestDb();
    try {
      const archiving = db.$transaction(async (tx) => {
        await tx.access.update({ where: { id: a.id }, data: archived() });
        await new Promise((r) => setTimeout(r, 1000));
      });
      await new Promise((r) => setTimeout(r, 300));
      const swap = other.accessSecret.update({ where: { accessId: a.id }, data: { encrypted: cipher({ ct: part(33, "F") }) } });
      await archiving;
      await expect(swap).rejects.toThrow(/Só acesso ativo/);
    } finally {
      await other.$disconnect();
    }
  });

  it("corrida: definir a primeira senha enquanto o arquivamento ainda não confirmou espera e é recusado", async () => {
    const a = await access();
    const other = createTestDb();
    try {
      const archiving = db.$transaction(async (tx) => {
        await tx.access.update({ where: { id: a.id }, data: archived() });
        await new Promise((r) => setTimeout(r, 1000));
      });
      await new Promise((r) => setTimeout(r, 300));
      const first = other.accessSecret.create({ data: { accessId: a.id, encrypted: cipher(), updatedById: ids.admin } });
      await archiving;
      await expect(first).rejects.toThrow(/Só acesso ativo/);
      expect(await db.accessSecret.count()).toBe(0);
    } finally {
      await other.$disconnect();
    }
  });

  it("acesso com senha não pode ser apagado", async () => {
    const a = await access();
    await secret(a.id, cipher());
    await expect(db.access.delete({ where: { id: a.id } })).rejects.toThrow(/permanente/);
  });
});

describe("auditoria", () => {
  it("aceita lista fechada de nomes de campos e eventos sem alterações", async () => {
    const a = await access();
    expect(await event(a.id, { type: "EDITADO", changes: ["nome", "url", "observacoes"], reason: "Ajuste de endereço" })).toMatchObject({ type: "EDITADO" });
    expect(await event(a.id, { type: "SENHA_REVELADA" })).toMatchObject({ changes: null });
    expect(await event(a.id, { type: "CRIADO", changes: ["nome", "categoria", "visibilidade"] })).toMatchObject({ type: "CRIADO" });
  });

  it("recusa valores nas alterações: só nomes da lista fechada, de 1 a 12", async () => {
    const a = await access();
    const bads = [{ senha: "x" }, "senha", ["senhaforte"], ["admin"], ["root"], ["Senha 123"], ["a b"], [123], [["nome"]], [{ nome: "x" }], [cipher()], ["Admin@2026"], [], new Array(13).fill("nome"), ["nome", "outro"], ["senha"]];
    for (const bad of bads) await expect(event(a.id, { type: "EDITADO", changes: bad })).rejects.toThrow(/acesso_eventos_alteracoes_chk/);
  });

  it("editar exige alterações; só CRIADO e EDITADO podem ter lista de campos", async () => {
    const a = await access();
    await expect(event(a.id, { type: "EDITADO" })).rejects.toThrow(/acesso_eventos_tipo_alteracoes_chk/);
    for (const type of ["CONSULTADO", "SENHA_REVELADA", "SENHA_COPIADA", "SENHA_DEFINIDA", "SENHA_ALTERADA", "SENHA_APAGADA", "ARQUIVADO", "REATIVADO", "ACESSO_NEGADO"] as const) {
      await expect(event(a.id, { type, changes: ["nome"] })).rejects.toThrow(/acesso_eventos_tipo_alteracoes_chk/);
    }
  });

  it("recusa motivo vazio ou com cara de cifrado", async () => {
    const a = await access();
    await expect(event(a.id, { reason: `tentativa ${cipher()}` })).rejects.toThrow(/acesso_eventos_motivo_chk/);
    await expect(event(a.id, { reason: "  " })).rejects.toThrow(/acesso_eventos_motivo_chk/);
  });

  it("tentativa negada pode ficar sem acesso e sem usuário; os outros tipos não", async () => {
    expect(await db.accessEvent.create({ data: { accessId: null, actorId: null, type: "ACESSO_NEGADO", reason: "USUARIO_INVALIDO" } })).toMatchObject({ accessId: null });
    expect(await db.accessEvent.create({ data: { accessId: null, actorId: ids.tech, type: "ACESSO_NEGADO" } })).toMatchObject({ actorId: ids.tech });
    await expect(db.accessEvent.create({ data: { accessId: null, actorId: ids.admin, type: "CONSULTADO" } })).rejects.toThrow(/acesso_eventos_negado_chk/);
    const a = await access();
    await expect(db.accessEvent.create({ data: { accessId: a.id, actorId: null, type: "CRIADO" } })).rejects.toThrow(/acesso_eventos_negado_chk/);
  });

  it("na tentativa negada o motivo é só um código fechado, nunca texto livre", async () => {
    const a = await access();
    for (const reason of ["Admin@2026", "senha digitada errado", "usuario inexistente", "sem_permissao"]) {
      await expect(event(a.id, { type: "ACESSO_NEGADO", reason })).rejects.toThrow(/acesso_eventos_negado_motivo_chk/);
    }
    for (const reason of ["SEM_PERMISSAO", "COFRE_FECHADO", "LIMITE_EXCEDIDO"]) {
      expect(await event(a.id, { type: "ACESSO_NEGADO", reason })).toMatchObject({ reason });
    }
  });

  it("eventos não podem ser editados, apagados nem regravados por upsert", async () => {
    const a = await access();
    const e = await event(a.id);
    await expect(db.accessEvent.update({ where: { id: e.id }, data: { reason: "alterado" } })).rejects.toThrow(/permanente/);
    await expect(db.accessEvent.delete({ where: { id: e.id } })).rejects.toThrow(/permanente/);
    await expect(db.accessEvent.upsert({ where: { id: e.id }, create: { accessId: a.id, actorId: ids.admin, type: "CRIADO" }, update: { reason: "x" } })).rejects.toThrow(/permanente/);
  });

  it("o acesso e o usuário do evento precisam existir; acesso com eventos não pode ser apagado", async () => {
    const a = await access();
    await expect(db.accessEvent.create({ data: { accessId: a.id, actorId: 99999, type: "CONSULTADO" } })).rejects.toThrow(/foreign key|usuario_id_fkey/i);
    await expect(db.accessEvent.create({ data: { accessId: 99999, actorId: ids.admin, type: "CONSULTADO" } })).rejects.toThrow(/foreign key|acesso_id_fkey/i);
    await event(a.id);
    await expect(db.access.delete({ where: { id: a.id } })).rejects.toThrow(/permanente/);
  });
});
