// Configuração do estoque, saldo inicial e situações, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer } from "@/modules/printers/service/catalog-service";
import { describeChanges } from "@/modules/supplies/domain/events";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { parseStockFilters, stockFiltersToQuery } from "@/modules/supplies/domain/stock-filters";
import { stockSituation, unitLabel } from "@/modules/supplies/domain/stock";
import { checkSupplyIntegrity } from "@/modules/supplies/queries/integrity";
import { countStockSituations, listStock } from "@/modules/supplies/queries/stock";
import { configureStock, registerInitialBalance } from "@/modules/supplies/service/stock-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; hp: number; supply: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: ti.id } })).id;
  const admin = await user("ana", "ADMIN");
  const tech = await user("caio", "TECNICO");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const supply = (await createSupply(db, admin, { manufacturerId: hp, code: "A1", color: "PRETO" })).id;
  ids = { admin, tech, hp, supply };
});

const stock = (supplyId = ids.supply) => db.supplyStock.findUniqueOrThrow({ where: { supplyId } });
const failsWith = (promise: Promise<unknown>, code: SupplyError["code"], field?: string) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.code === code && (!field || e.field === field));
const configure = (extra: Partial<Parameters<typeof configureStock>[2]> = {}, actor = ids.admin) =>
  configureStock(db, actor, { supplyId: ids.supply, minimum: "2", unit: "unidade", location: "Armário 3", ...extra });
const initial = (quantity: string | number, supplyId = ids.supply, actor = ids.admin) => registerInitialBalance(db, actor, { supplyId, quantity });
const events = () => db.supplyEvent.findMany({ where: { supplyId: ids.supply, type: "ESTOQUE_CONFIGURADO" } });

describe("situação do estoque", () => {
  it.each([
    [{ active: false, quantity: 9, minimum: 0 }, "INATIVO"],
    [{ active: true, quantity: 0, minimum: 0 }, "SEM_ESTOQUE"],
    [{ active: true, quantity: 2, minimum: 2 }, "BAIXO"],
    [{ active: true, quantity: 3, minimum: 2 }, "DISPONIVEL"],
    [{ active: true, quantity: 1, minimum: 0 }, "DISPONIVEL"],
  ] as const)("%o → %s", (input, expected) => expect(stockSituation(input)).toBe(expected));
});

describe("unidade", () => {
  it("só a padrão ganha plural", () => {
    expect([unitLabel("unidade", 1), unitLabel("unidade", 0), unitLabel("caixa", 3)]).toEqual(["unidade", "unidades", "caixa"]);
  });
});

describe("configuração do estoque", () => {
  it("grava mínimo, unidade e local com auditoria, sem tocar no saldo", async () => {
    await configure({ unit: "caixa" });
    expect(await stock()).toMatchObject({ minimum: 2, unit: "caixa", location: "Armário 3", quantity: 0, lastMovementAt: null });
    const [event] = await events();
    expect(describeChanges(event.changes)).toEqual([
      { label: "Estoque mínimo", from: "0", to: "2" },
      { label: "Unidade", from: "unidade", to: "caixa" },
      { label: "Local de armazenamento", from: "—", to: "Armário 3" },
    ]);
    expect(await db.stockMovement.count()).toBe(0);
  });

  it("sem mudança não grava nada; unidade vazia vira 'unidade' e local vazio vira nulo", async () => {
    await configure();
    await configure({ unit: "" });
    expect(await events()).toHaveLength(1);
    await configure({ location: "" });
    expect(await stock()).toMatchObject({ location: null, unit: "unidade" });
  });

  it.each([["-1"], ["1.5"], [""], ["abc"], ["1000001"]])("recusa mínimo %j", async (minimum) => {
    await failsWith(configure({ minimum }), "DADOS_INVALIDOS", "minimum");
  });

  it("só administrador configura; suprimento inexistente é recusado", async () => {
    await failsWith(configure({}, ids.tech), "SEM_PERMISSAO");
    await failsWith(configure({ supplyId: 999_999 }), "NAO_ENCONTRADO");
  });

  it("versão antiga do formulário gera conflito", async () => {
    const before = (await stock()).updatedAt;
    await configure({ expectedUpdatedAt: before });
    await failsWith(configure({ minimum: "5", expectedUpdatedAt: before }), "CONFLITO");
    expect((await stock()).minimum).toBe(2);
  });
});

describe("saldo inicial", () => {
  it("vira movimentação SALDO_INICIAL e atualiza o estoque", async () => {
    await initial("7");
    expect(await stock()).toMatchObject({ quantity: 7 });
    expect(await db.stockMovement.findMany()).toMatchObject([{ type: "SALDO_INICIAL", quantity: 7, balanceBefore: 0, balanceAfter: 7, actorId: ids.admin }]);
    expect((await checkSupplyIntegrity(db)).problems).toEqual([]);
  });

  it("só uma vez, mesmo com dois envios simultâneos", async () => {
    const results = await Promise.allSettled([initial(3), initial(4)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await failsWith(initial(1), "CONFLITO");
    expect(await db.stockMovement.count()).toBe(1);
  });

  it.each([["0"], ["-2"], ["1.5"], [""]])("recusa quantidade %j", async (quantity) => {
    await failsWith(initial(quantity), "DADOS_INVALIDOS", "quantity");
  });

  it("só administrador registra", async () => {
    await failsWith(initial(1, ids.supply, ids.tech), "SEM_PERMISSAO");
    expect(await db.stockMovement.count()).toBe(0);
  });
});

describe("consulta do estoque", () => {
  async function scenario() {
    const make = async (code: string, quantity: number, minimum: number) => {
      const id = (await createSupply(db, ids.admin, { manufacturerId: ids.hp, code, color: "PRETO" })).id;
      if (quantity) await initial(quantity, id);
      if (minimum) await configureStock(db, ids.admin, { supplyId: id, minimum, unit: "unidade", location: "" });
      return id;
    };
    await make("B-OK", 10, 2);
    await make("C-BAIXO", 2, 2);
    const off = await make("D-FORA", 5, 0);
    await updateSupply(db, ids.admin, { id: off, manufacturerId: ids.hp, code: "D-FORA", color: "PRETO", active: false });
  }
  const codes = async (query: Record<string, string>) => (await listStock(db, parseStockFilters(query))).items.map((i) => i.supply.code);

  it("filtra por situação; sem filtro mostra os ativos", async () => {
    await scenario();
    expect(await codes({})).toEqual(["A1", "B-OK", "C-BAIXO"]);
    expect(await codes({ situacao: "disponivel" })).toEqual(["B-OK"]);
    expect(await codes({ situacao: "baixo" })).toEqual(["C-BAIXO"]);
    expect(await codes({ situacao: "sem" })).toEqual(["A1"]);
    expect(await codes({ situacao: "inativo" })).toEqual(["D-FORA"]);
    expect(await codes({ q: "bai" })).toEqual(["C-BAIXO"]);
  });

  it("conta cada situação", async () => {
    await scenario();
    expect(await countStockSituations(db)).toEqual({ DISPONIVEL: 1, BAIXO: 1, SEM_ESTOQUE: 1, INATIVO: 1 });
  });

  it("filtros vão e voltam pelo endereço; valor inválido é ignorado", () => {
    const filters = parseStockFilters({ situacao: "baixo", tipo: "TONER", pagina: "2", q: " x " });
    expect(stockFiltersToQuery(filters)).toBe("?q=x&tipo=TONER&situacao=baixo&pagina=2");
    expect(parseStockFilters({ situacao: "zzz", tipo: "zzz" })).toMatchObject({ situation: null, type: null, page: 1 });
  });
});
