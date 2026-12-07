// Artigos ligados a impressoras, modelos, toners e fabricantes, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { KnowledgeError, articleScope } from "@/modules/knowledge/domain/rules";
import { getArticleEquipment, getArticleEquipmentIds, getArticlesForPrinter, getArticlesForToner, getEquipmentChoices } from "@/modules/knowledge/queries/equipment";
import { changeArticleStatus, createArticle, updateArticle } from "@/modules/knowledge/service/article-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: {
  admin: number; tech: number; requester: number; cat: number; type: number;
  hp: number; brother: number; modelA: number; modelB: number; printerA1: number; printerA2: number; printerB: number; tonerA: number; tonerB: number;
};

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  const hp = await db.manufacturer.create({ data: { name: "HP" } });
  const brother = await db.manufacturer.create({ data: { name: "Brother" } });
  const modelA = await db.printerModel.create({ data: { name: "M404", manufacturerId: hp.id } });
  const modelB = await db.printerModel.create({ data: { name: "L5100", manufacturerId: brother.id } });
  const printer = (name: string, modelId: number) => db.printer.create({ data: { name, modelId, sectorId: ti.id } });
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Ana", "SOLICITANTE"),
    cat: (await db.kbCategory.create({ data: { name: "Impressoras" } })).id,
    type: (await db.kbType.create({ data: { name: "Tutorial" } })).id,
    hp: hp.id, brother: brother.id, modelA: modelA.id, modelB: modelB.id,
    printerA1: (await printer("Financeiro 1", modelA.id)).id,
    printerA2: (await printer("Financeiro 2", modelA.id)).id,
    printerB: (await printer("Recepção", modelB.id)).id,
    tonerA: (await db.tonerModel.create({ data: { name: "Toner HP 58A", code: "CF258A", color: "PRETO", manufacturerId: hp.id } })).id,
    tonerB: (await db.tonerModel.create({ data: { name: "Toner Brother TN", code: "TN3472", color: "PRETO", manufacturerId: brother.id } })).id,
  };
});

const base = (over: Record<string, unknown> = {}) => ({
  title: "Procedimento da impressora",
  summary: "Resumo do artigo de teste.",
  content: "texto",
  typeId: ids.type,
  categoryId: ids.cat,
  visibility: "TODOS" as const,
  ...over,
});
async function add(title: string, links: Record<string, string>, publish = true) {
  const a = await createArticle(db, ids.tech, base({ title, ...links }));
  if (publish) await changeArticleStatus(db, ids.admin, { id: a.id, to: "PUBLICADO" });
  return a;
}
const code = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof KnowledgeError ? e.code : "OUTRO"));
const admin = () => articleScope({ id: ids.admin, role: "ADMIN", active: true })!;
const requester = () => articleScope({ id: ids.requester, role: "SOLICITANTE", active: true })!;
const printerA1 = { id: 0, modelId: 0, manufacturerId: 0, modelName: "M404", manufacturerName: "HP" };
const forPrinter = (scope: ReturnType<typeof admin>, over: Partial<typeof printerA1> = {}) =>
  getArticlesForPrinter(db, scope, { ...printerA1, id: ids.printerA1, modelId: ids.modelA, manufacturerId: ids.hp, ...over });

describe("vínculos no cadastro", () => {
  it("grava e devolve os quatro tipos de vínculo", async () => {
    const a = await add("Tudo ligado", {
      printers: `${ids.printerA1}, ${ids.printerA2}`,
      printerModels: String(ids.modelA),
      tonerModels: String(ids.tonerA),
      manufacturers: String(ids.hp),
    });
    expect(await getArticleEquipmentIds(db, a.id)).toEqual({
      printers: [ids.printerA1, ids.printerA2],
      printerModels: [ids.modelA],
      tonerModels: [ids.tonerA],
      manufacturers: [ids.hp],
    });
    const names = await getArticleEquipment(db, a.id);
    expect(names.printers.map((p) => p.name)).toEqual(["Financeiro 1", "Financeiro 2"]);
    expect(names.printerModels[0].name).toBe("HP M404");
    expect(names.tonerModels[0].name).toBe("Toner HP 58A (CF258A)");
  });

  it("recusa item inexistente e valor fora do formato, sem criar o artigo", async () => {
    expect(await code(createArticle(db, ids.tech, base({ printers: "99999" })))).toBe("DADOS_INVALIDOS");
    expect(await code(createArticle(db, ids.tech, base({ tonerModels: "abc" })))).toBe("DADOS_INVALIDOS");
    expect(await db.kbArticle.count()).toBe(0);
  });

  it("editar troca só o que mudou e retirar tudo desvincula", async () => {
    const a = await add("Muda vínculos", { printers: String(ids.printerA1), manufacturers: String(ids.hp) });
    await updateArticle(db, ids.admin, { ...base({ title: "Muda vínculos", printers: String(ids.printerB), manufacturers: String(ids.hp) }), id: a.id });
    expect(await getArticleEquipmentIds(db, a.id)).toMatchObject({ printers: [ids.printerB], manufacturers: [ids.hp] });
    await updateArticle(db, ids.admin, { ...base({ title: "Muda vínculos" }), id: a.id });
    expect(await getArticleEquipmentIds(db, a.id)).toEqual({ printers: [], printerModels: [], tonerModels: [], manufacturers: [] });
  });

  it("mudar só os equipamentos não gera versão do texto", async () => {
    const a = await add("Só equipamento", {});
    await updateArticle(db, ids.admin, { ...base({ title: "Só equipamento", printers: String(ids.printerA1) }), id: a.id });
    expect((await db.kbArticle.findUniqueOrThrow({ where: { id: a.id } })).currentVersion).toBe(1);
  });

  it("os cadastros de equipamentos não são alterados", async () => {
    const before = await db.printer.findMany({ orderBy: { id: "asc" } });
    await add("Sem efeito colateral", { printers: String(ids.printerA1), tonerModels: String(ids.tonerA) });
    expect(await db.printer.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  });

  it("opções do editor trazem impressoras, modelos, toners e fabricantes", async () => {
    const choices = await getEquipmentChoices(db);
    expect(choices.printers).toHaveLength(3);
    expect(choices.printerModels.map((m) => m.label)).toEqual(["Brother L5100", "HP M404"]);
    expect(choices.tonerModels).toHaveLength(2);
    expect(choices.manufacturers.map((m) => m.label)).toEqual(["Brother", "HP"]);
  });
});

describe("artigos de uma impressora", () => {
  it("junta vínculo direto, por modelo e por fabricante, com o motivo, do mais específico ao mais amplo", async () => {
    await add("Do fabricante", { manufacturers: String(ids.hp) });
    await add("Do modelo", { printerModels: String(ids.modelA) });
    await add("Desta impressora", { printers: String(ids.printerA1) });
    await add("De outra marca", { printers: String(ids.printerB), manufacturers: String(ids.brother) });
    const found = await forPrinter(admin());
    expect(found.map((a) => [a.title, a.reasons])).toEqual([
      ["Desta impressora", ["Esta impressora"]],
      ["Do modelo", ["Modelo M404"]],
      ["Do fabricante", ["Fabricante HP"]],
    ]);
  });

  it("reúne os motivos quando o artigo casa de mais de uma forma", async () => {
    await add("Casa de duas formas", { printers: String(ids.printerA1), printerModels: String(ids.modelA) });
    const [item] = await forPrinter(admin());
    expect(item.reasons).toEqual(["Esta impressora", "Modelo M404"]);
  });

  it("lista os motivos sempre do mais específico ao mais amplo", async () => {
    await add("Casa de três formas", { manufacturers: String(ids.hp), printerModels: String(ids.modelA), printers: String(ids.printerA1) });
    const [item] = await forPrinter(admin());
    expect(item.reasons).toEqual(["Esta impressora", "Modelo M404", "Fabricante HP"]);
  });

  it("não mostra rascunho, arquivado nem artigo fora da visibilidade", async () => {
    await add("Rascunho", { printers: String(ids.printerA1) }, false);
    const arquivado = await add("Arquivado", { printers: String(ids.printerA1) });
    await changeArticleStatus(db, ids.admin, { id: arquivado.id, to: "ARQUIVADO" });
    const interno = await createArticle(db, ids.tech, base({ title: "Só da equipe", visibility: "EQUIPE_TI", printers: String(ids.printerA1) }));
    await changeArticleStatus(db, ids.admin, { id: interno.id, to: "PUBLICADO" });
    await add("Público", { printers: String(ids.printerA1) });
    expect((await forPrinter(admin())).map((a) => a.title).sort()).toEqual(["Público", "Só da equipe"]);
    expect((await forPrinter(requester())).map((a) => a.title)).toEqual(["Público"]);
  });

  it("respeita o limite de itens", async () => {
    for (const n of [1, 2, 3]) await add(`Artigo ${n}`, { printers: String(ids.printerA1) });
    expect(await getArticlesForPrinter(db, admin(), { id: ids.printerA1, modelId: ids.modelA, manufacturerId: ids.hp, modelName: "M404", manufacturerName: "HP" }, 2)).toHaveLength(2);
  });
});

describe("artigos de um toner", () => {
  it("junta vínculo direto e por fabricante", async () => {
    await add("Do toner", { tonerModels: String(ids.tonerA) });
    await add("Do fabricante", { manufacturers: String(ids.hp) });
    await add("De outro toner", { tonerModels: String(ids.tonerB) });
    const found = await getArticlesForToner(db, admin(), { id: ids.tonerA, manufacturerId: ids.hp, manufacturerName: "HP" });
    expect(found.map((a) => [a.title, a.reasons])).toEqual([
      ["Do toner", ["Este modelo de toner"]],
      ["Do fabricante", ["Fabricante HP"]],
    ]);
  });
});
