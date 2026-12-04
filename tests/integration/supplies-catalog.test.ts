// Cadastro de modelos de suprimento (com auditoria) e consultas, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel, updateManufacturer } from "@/modules/printers/service/catalog-service";
import { describeChanges } from "@/modules/supplies/domain/events";
import { parseSupplyFilters } from "@/modules/supplies/domain/list-filters";
import { SupplyError, colorMismatch } from "@/modules/supplies/domain/rules";
import { getSupplyDetail, listSupplies } from "@/modules/supplies/queries/catalog";
import { addTonerCompatibility, updateTonerCompatibility } from "@/modules/supplies/service/compatibility-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; requester: number; hp: number; brother: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  const admin = await user("Admin", "ADMIN");
  const tech = await user("Tecnico", "TECNICO");
  const requester = await user("Ana", "SOLICITANTE");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const brother = (await createManufacturer(db, admin, { name: "Brother" })).id;
  ids = { admin, tech, requester, hp, brother };
});

const base = () => ({ manufacturerId: ids.hp, name: "Toner preto 58A", code: "cf258a", type: "TONER" as const, color: "PRETO" as const });
const events = (supplyId: number) => db.supplyEvent.findMany({ where: { supplyId }, orderBy: { id: "asc" } });
const failsWith = (promise: Promise<unknown>, code: SupplyError["code"], field?: string) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.code === code && (field === undefined || e.field === field));

describe("cadastro", () => {
  it("grava todos os campos, cria o estoque zerado e registra quem cadastrou", async () => {
    const s = await createSupply(db, ids.admin, {
      ...base(), technology: "LASER", origin: "ORIGINAL", capacity: "Alta", description: "Preto", notes: "Linha 1\nLinha 2", yieldPages: "3000",
    });
    expect(s).toMatchObject({ code: "CF258A", name: "Toner preto 58A", technology: "LASER", origin: "ORIGINAL", capacity: "Alta", notes: "Linha 1\nLinha 2", yieldPages: 3000, active: true });
    expect((await db.supplyStock.findUniqueOrThrow({ where: { supplyId: s.id } })).quantity).toBe(0);
    expect(await events(s.id)).toMatchObject([{ type: "CADASTRO", actorId: ids.admin, changes: null }]);
  });

  it("só o essencial é obrigatório; nome e tipo omitidos viram código e toner", async () => {
    const s = await createSupply(db, ids.admin, { manufacturerId: ids.hp, code: "x1", color: "CIANO", name: "", origin: "" as never, technology: "" as never });
    expect(s).toMatchObject({ name: "X1", type: "TONER", technology: null, origin: null, capacity: null, yieldPages: null });
  });

  it("cor é obrigatória para toner e cartucho, e opcional nos demais tipos", async () => {
    for (const type of ["TONER", "CARTUCHO_TINTA"] as const) await failsWith(createSupply(db, ids.admin, { ...base(), type, color: "" as never }), "DADOS_INVALIDOS", "color");
    const drum = await createSupply(db, ids.admin, { ...base(), type: "CILINDRO", color: "" as never });
    expect(drum).toMatchObject({ type: "CILINDRO", color: null });
  });

  it("recusa dados inválidos, apontando o campo", async () => {
    await failsWith(createSupply(db, ids.admin, { ...base(), code: " " }), "DADOS_INVALIDOS", "code");
    await failsWith(createSupply(db, ids.admin, { ...base(), name: "a" }), "DADOS_INVALIDOS", "name");
    await failsWith(createSupply(db, ids.admin, { ...base(), type: "FITA" as never }), "DADOS_INVALIDOS", "type");
    await failsWith(createSupply(db, ids.admin, { ...base(), origin: "PIRATA" as never }), "DADOS_INVALIDOS", "origin");
    await failsWith(createSupply(db, ids.admin, { ...base(), yieldPages: "0" }), "DADOS_INVALIDOS", "yieldPages");
    expect(await db.tonerModel.count()).toBe(0);
  });

  it("código repetido no mesmo fabricante é duplicidade, inclusive em cadastros simultâneos", async () => {
    await createSupply(db, ids.admin, base());
    await failsWith(createSupply(db, ids.admin, { ...base(), code: "CF258A", name: "Outro nome" }), "DUPLICADO", "code");
    await createSupply(db, ids.admin, { ...base(), manufacturerId: ids.brother });
    const both = await Promise.allSettled([createSupply(db, ids.admin, { ...base(), code: "z9" }), createSupply(db, ids.admin, { ...base(), code: "Z9" })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await db.tonerModel.count()).toBe(3);
    expect(await db.supplyEvent.count()).toBe(3);
  });

  it("somente administrador cadastra ou edita; fabricante inativo é recusado", async () => {
    const s = await createSupply(db, ids.admin, base());
    for (const actor of [ids.tech, ids.requester]) {
      await failsWith(createSupply(db, actor, { ...base(), code: "n1" }), "SEM_PERMISSAO");
      await failsWith(updateSupply(db, actor, { ...base(), id: s.id, active: false }), "SEM_PERMISSAO");
    }
    await updateManufacturer(db, ids.admin, { id: ids.brother, name: "Brother", active: false });
    await failsWith(createSupply(db, ids.admin, { ...base(), manufacturerId: ids.brother }), "DADOS_INVALIDOS", "manufacturerId");
  });
});

describe("edição e desativação", () => {
  it("registra só o que mudou, com o antes e o depois", async () => {
    const s = await createSupply(db, ids.admin, base());
    await updateSupply(db, ids.admin, { ...base(), id: s.id, active: true, manufacturerId: ids.brother, yieldPages: "1500" });
    const [, changed] = await events(s.id);
    expect(changed).toMatchObject({
      type: "DADOS_ALTERADOS",
      changes: { fabricante: { de: "HP", para: "Brother" }, rendimento: { de: null, para: 1500 } },
    });
    expect(Object.keys(changed.changes as object)).toEqual(["fabricante", "rendimento"]);
  });

  it("salvar sem mudança não cria evento nem altera a data", async () => {
    const s = await createSupply(db, ids.admin, base());
    const same = await updateSupply(db, ids.admin, { ...base(), id: s.id, active: true });
    expect(same.updatedAt).toEqual(s.updatedAt);
    expect(await events(s.id)).toHaveLength(1);
  });

  it("desativar e reativar ficam registrados; nada é apagado", async () => {
    const s = await createSupply(db, ids.admin, base());
    await updateSupply(db, ids.admin, { ...base(), id: s.id, active: false });
    await updateSupply(db, ids.admin, { ...base(), id: s.id, active: true, name: "Toner 58A" });
    expect((await events(s.id)).map((e) => e.type)).toEqual(["CADASTRO", "DESATIVADO", "DADOS_ALTERADOS", "ATIVADO"]);
  });

  it("recusa edição feita sobre uma versão antiga e suprimento inexistente", async () => {
    const s = await createSupply(db, ids.admin, base());
    await updateSupply(db, ids.admin, { ...base(), id: s.id, active: true, capacity: "Alta", expectedUpdatedAt: s.updatedAt });
    await failsWith(updateSupply(db, ids.admin, { ...base(), id: s.id, active: false, expectedUpdatedAt: s.updatedAt }), "CONFLITO");
    await failsWith(updateSupply(db, ids.admin, { ...base(), id: 999_999, active: true }), "NAO_ENCONTRADO");
  });

  it("a edição do cadastro não altera o saldo", async () => {
    const s = await createSupply(db, ids.admin, base());
    await updateSupply(db, ids.admin, { ...base(), id: s.id, active: true, name: "Novo nome", ...({ quantity: 50 } as object) });
    expect((await db.supplyStock.findUniqueOrThrow({ where: { supplyId: s.id } })).quantity).toBe(0);
  });
});

describe("consultas", () => {
  it("lista com pesquisa, filtros e paginação", async () => {
    await createSupply(db, ids.admin, base());
    await createSupply(db, ids.admin, { manufacturerId: ids.brother, code: "dr3400", name: "Cilindro DR", type: "CILINDRO" });
    const old = await createSupply(db, ids.admin, { ...base(), code: "old1", name: "Antigo" });
    await updateSupply(db, ids.admin, { ...base(), id: old.id, code: "old1", name: "Antigo", active: false });
    const codes = async (params: Record<string, string>) => (await listSupplies(db, parseSupplyFilters(params))).items.map((s) => s.code);

    expect(await codes({})).toEqual(["DR3400", "CF258A"]);
    expect(await codes({ situacao: "todos" })).toEqual(["OLD1", "DR3400", "CF258A"]);
    expect(await codes({ situacao: "inativos" })).toEqual(["OLD1"]);
    expect(await codes({ q: "58a" })).toEqual(["CF258A"]);
    expect(await codes({ q: "brother" })).toEqual(["DR3400"]);
    expect(await codes({ tipo: "CILINDRO" })).toEqual(["DR3400"]);
    expect(await codes({ fabricante: String(ids.hp) })).toEqual(["CF258A"]);
    expect(await listSupplies(db, parseSupplyFilters({ pagina: "99" }))).toMatchObject({ total: 2, page: 1, pages: 1 });
  });

  it("parâmetros inválidos na URL são ignorados", () => {
    expect(parseSupplyFilters({ tipo: "X", situacao: "?", fabricante: "abc", pagina: "-3", q: "  " })).toEqual({
      q: "", type: null, manufacturerId: null, status: "ativos", page: 1,
    });
  });

  it("detalhe traz compatibilidades ativas, com aviso de cor, e o histórico mais recente primeiro", async () => {
    const mono = await createPrinterModel(db, ids.admin, { manufacturerId: ids.hp, name: "Mono", color: "nao" as never });
    const other = await createPrinterModel(db, ids.admin, { manufacturerId: ids.hp, name: "Velha" });
    const s = await createSupply(db, ids.admin, { ...base(), color: "CIANO" });
    await addTonerCompatibility(db, ids.admin, { printerModelId: mono.id, tonerModelId: s.id });
    const gone = await addTonerCompatibility(db, ids.admin, { printerModelId: other.id, tonerModelId: s.id });
    await updateTonerCompatibility(db, ids.admin, { id: gone.id, active: false });
    await updateSupply(db, ids.admin, { ...base(), id: s.id, color: "CIANO", active: false });

    const detail = (await getSupplyDetail(db, s.id))!;
    expect(detail.compatibilities.map((c) => [c.printerModel.name, c.active])).toEqual([["Mono", true], ["Velha", false]]);
    expect(colorMismatch(detail.color, detail.compatibilities[0].printerModel.color)).toBe(true);
    expect(detail.events.map((e) => [e.type, e.actor.name])).toEqual([["DESATIVADO", "Admin"], ["CADASTRO", "Admin"]]);
    expect(await getSupplyDetail(db, 999_999)).toBeNull();
  });
});

describe("regras puras", () => {
  it("aviso de cor só quando o suprimento é colorido e a impressora é monocromática", () => {
    expect([colorMismatch("PRETO", false), colorMismatch("MAGENTA", true), colorMismatch("MAGENTA", null), colorMismatch(null, false), colorMismatch("TRICOLOR", false)]).toEqual([
      false, false, false, false, true,
    ]);
  });

  it("descreve as alterações para o histórico", () => {
    expect(describeChanges({ tipo: { de: "TONER", para: "CILINDRO" }, cor: { de: "PRETO", para: null } })).toEqual([
      { label: "Tipo", from: "Toner", to: "Cilindro" },
      { label: "Cor", from: "Preto", to: "—" },
    ]);
    expect(describeChanges(null)).toEqual([]);
  });
});
