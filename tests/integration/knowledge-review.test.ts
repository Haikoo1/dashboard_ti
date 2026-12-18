// Restaurar versões e publicação direta, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError } from "@/modules/knowledge/domain/rules";
import { listVersions } from "@/modules/knowledge/queries/versions";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { restoreVersion } from "@/modules/knowledge/service/version-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; tech2: number; requester: number; cat: number; type: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    tech2: await user("Outro", "TECNICO"),
    requester: await user("Ana", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
  };
});

const base = () => ({ summary: "Resumo do artigo de teste.", typeId: ids.type, categoryId: ids.cat, visibility: "TODOS" as const });

/** Artigo publicado na versão 1. */
async function published(content = "linha 1\nlinha 2") {
  const a = await createArticle(db, ids.tech, { ...base(), title: "Artigo de teste", content });
  return changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
}
const edit = (id: number, content: string, changeNote?: string) =>
  updateArticle(db, ids.admin, { ...base(), id, title: "Artigo de teste", content, changeNote });
const reload = (id: number) => db.kbArticle.findUniqueOrThrow({ where: { id } });
const code = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof KnowledgeError ? e.code : "OUTRO"));

describe("restaurar versão", () => {
  it("cria versão nova com o texto antigo e guarda de onde veio", async () => {
    const a = await published("original");
    await edit(a.id, "alterado", "Mudou");
    const restored = await restoreVersion(db, ids.admin, { articleId: a.id, number: 1 });
    expect(restored.content).toBe("original");
    expect(restored.currentVersion).toBe(3);
    const versions = await listVersions(db, a.id);
    expect(versions.map((v) => v.number)).toEqual([3, 2, 1]);
    expect(versions[0]).toMatchObject({ restoredFromNumber: 1, changeNote: "Restaurada da versão 1" });
    expect(versions[0].author.name).toBe("Admin");
  });

  it("só o administrador restaura", async () => {
    const a = await published("original");
    await edit(a.id, "alterado");
    expect(await code(restoreVersion(db, ids.tech, { articleId: a.id, number: 1 }))).toBe("SEM_PERMISSAO");
    expect(await code(restoreVersion(db, ids.requester, { articleId: a.id, number: 1 }))).toBe("SEM_PERMISSAO");
  });

  it("recusa versão inexistente, texto igual ao atual e artigo arquivado", async () => {
    const a = await published("original");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 9 }))).toBe("NAO_ENCONTRADO");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1 }))).toBe("DADOS_INVALIDOS");
    await edit(a.id, "alterado");
    await changeArticleStatus(db, ids.admin, { id: a.id, to: "ARQUIVADO" });
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1 }))).toBe("TRANSICAO_INVALIDA");
  });

  it("detecta edição simultânea pelo expectedUpdatedAt", async () => {
    const a = await published("original");
    const antigo = (await reload(a.id)).updatedAt;
    await edit(a.id, "alterado");
    expect(await code(restoreVersion(db, ids.admin, { articleId: a.id, number: 1, expectedUpdatedAt: antigo }))).toBe("CONFLITO");
  });

  it("versões continuam sem poder ser alteradas ou apagadas no banco", async () => {
    const a = await published("original");
    await expect(db.kbArticleVersion.deleteMany({ where: { articleId: a.id } })).rejects.toThrow();
    await expect(db.kbArticleVersion.updateMany({ where: { articleId: a.id }, data: { title: "x" } })).rejects.toThrow();
  });
});

describe("publicação direta", () => {
  it("rascunho publica sem passar por revisão e cada edição gera uma versão", async () => {
    const a = await createArticle(db, ids.admin, { ...base(), title: "Artigo de teste", content: "v1" });
    expect(await code(changeArticleStatus(db, ids.admin, { id: a.id, to: "EM_REVISAO" }))).toBe("TRANSICAO_INVALIDA");
    const pub = await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
    expect(pub.currentVersion).toBe(1);
    await edit(a.id, "v2", "ajuste");
    await edit(a.id, "v3");
    expect((await listVersions(db, a.id)).map((v) => v.number)).toEqual([3, 2, 1]);
  });
});
