// Entradas, saídas, ajustes, estornos e histórico, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer } from "@/modules/printers/service/catalog-service";
import { movementFiltersToQuery, parseMovementFilters } from "@/modules/supplies/domain/movement-filters";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { checkSupplyIntegrity } from "@/modules/supplies/queries/integrity";
import { listMovements } from "@/modules/supplies/queries/movements";
import { adjustStock, registerMovement, reverseMovement } from "@/modules/supplies/service/movement-service";
import { registerInitialBalance } from "@/modules/supplies/service/stock-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; tech: number; user: number; hp: number; supply: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const person = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: ti.id } })).id;
  const admin = await person("ana", "ADMIN");
  const tech = await person("caio", "TECNICO");
  const user = await person("bia", "SOLICITANTE");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const supply = (await createSupply(db, admin, { manufacturerId: hp, code: "A1", color: "PRETO" })).id;
  ids = { admin, tech, user, hp, supply };
});

type Input = Parameters<typeof registerMovement>[2];
const move = (type: Input["type"], quantity: number | string, extra: Partial<Input> = {}, actor = ids.tech, now?: Date) =>
  registerMovement(db, actor, { supplyId: ids.supply, type, quantity, ...extra }, { now });
const quantity = async () => (await db.supplyStock.findUniqueOrThrow({ where: { supplyId: ids.supply } })).quantity;
const failsWith = (promise: Promise<unknown>, code: SupplyError["code"], field?: string) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.code === code && (!field || e.field === field));
const intact = async () => expect((await checkSupplyIntegrity(db)).problems).toEqual([]);
const deactivate = () => updateSupply(db, ids.admin, { id: ids.supply, manufacturerId: ids.hp, code: "A1", color: "PRETO", active: false });

describe("entradas e saídas", () => {
  it("compra e instalação não pedem justificativa; os demais tipos pedem", async () => {
    await move("ENTRADA_COMPRA", "10", { notes: "NF fictícia" });
    await move("ENTRADA_REPOSICAO", 1);
    for (const type of ["DEVOLUCAO_ESTOQUE", "ENTRADA_OUTRA", "DEVOLUCAO_FORNECEDOR", "SAIDA_OUTRA"] as const) {
      await failsWith(move(type, 1, { reason: "  " }), "DADOS_INVALIDOS", "reason");
      await move(type, 1, { reason: "motivo" });
    }
    expect(await quantity()).toBe(11);
    await intact();
  });

  it("transferência exige destino e justificativa", async () => {
    await move("ENTRADA_COMPRA", 3);
    await failsWith(move("SAIDA_TRANSFERENCIA", 1, { reason: "x" }), "DADOS_INVALIDOS", "destination");
    expect(await move("SAIDA_TRANSFERENCIA", 1, { reason: "filial", destination: "Filial 2" })).toMatchObject({ destination: "Filial 2", balanceAfter: 2 });
  });

  it("descarte exige motivo e justificativa; campos de outro tipo são ignorados", async () => {
    await move("ENTRADA_COMPRA", 3, { discardReason: "VENCIDO", destination: "x" });
    expect(await db.stockMovement.findFirstOrThrow()).toMatchObject({ discardReason: null, destination: null });
    await failsWith(move("DESCARTE", 1, { reason: "x" }), "DADOS_INVALIDOS", "discardReason");
    expect(await move("DESCARTE", 1, { reason: "vazou", discardReason: "DANIFICADO" })).toMatchObject({ discardReason: "DANIFICADO" });
  });

  it("saída sem saldo é recusada", async () => {
    await failsWith(move("SAIDA_OUTRA", 1, { reason: "x" }), "ESTOQUE_INSUFICIENTE", "quantity");
    expect(await db.stockMovement.count()).toBe(0);
  });

  it("tipos de instalação, ajuste, saldo inicial e estorno não entram por aqui", async () => {
    for (const type of ["SAIDA_INSTALACAO", "AJUSTE_ENTRADA", "SALDO_INICIAL", "ESTORNO"]) {
      await failsWith(move(type as Input["type"], 1, { reason: "x" }), "DADOS_INVALIDOS", "type");
    }
  });

  it("modelo inativo não recebe compra nem reposição, mas pode ter saída", async () => {
    await move("ENTRADA_COMPRA", 2);
    await deactivate();
    await failsWith(move("ENTRADA_COMPRA", 1), "DADOS_INVALIDOS", "type");
    await failsWith(move("ENTRADA_REPOSICAO", 1), "DADOS_INVALIDOS", "type");
    await move("SAIDA_OUTRA", 1, { reason: "uso" });
    expect(await quantity()).toBe(1);
  });

  it("solicitante não movimenta; saídas simultâneas não deixam o saldo negativo", async () => {
    await move("ENTRADA_COMPRA", 3);
    await failsWith(move("ENTRADA_COMPRA", 1, {}, ids.user), "SEM_PERMISSAO");
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => move("SAIDA_OUTRA", 1, { reason: "x" })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await quantity()).toBe(0);
    await intact();
  });
});

describe("ajuste de inventário", () => {
  const adjust = (counted: number | string, actor = ids.admin, reason = "contagem") => adjustStock(db, actor, { supplyId: ids.supply, counted, reason });

  it("calcula a diferença para mais e para menos", async () => {
    expect(await adjust("4")).toMatchObject({ type: "AJUSTE_ENTRADA", quantity: 4, balanceAfter: 4 });
    expect(await adjust(0)).toMatchObject({ type: "AJUSTE_SAIDA", quantity: 4, balanceAfter: 0 });
    await intact();
  });

  it("recusa contagem igual ao saldo, negativa, sem justificativa ou por técnico", async () => {
    await failsWith(adjust(0), "DADOS_INVALIDOS", "counted");
    await failsWith(adjust(-1), "DADOS_INVALIDOS", "counted");
    await failsWith(adjust("", ids.admin), "DADOS_INVALIDOS", "counted");
    await failsWith(adjust(2, ids.admin, ""), "DADOS_INVALIDOS", "reason");
    await failsWith(adjust(2, ids.tech), "SEM_PERMISSAO");
    expect(await db.stockMovement.count()).toBe(0);
  });
});

describe("estorno", () => {
  const reverse = (movementId: number, actor = ids.admin, reason = "lançado errado") => reverseMovement(db, actor, { movementId, reason });

  it("cria a movimentação inversa ligada à original, que permanece", async () => {
    const entry = await move("ENTRADA_COMPRA", 5);
    const undo = await reverse(entry.id);
    expect(undo).toMatchObject({ type: "ESTORNO", reversesId: entry.id, quantity: 5, balanceBefore: 5, balanceAfter: 0 });
    expect(await db.stockMovement.count()).toBe(2);
    await intact();
  });

  it("estorno de saída devolve a quantidade; saldo inicial também pode ser estornado", async () => {
    const start = await registerInitialBalance(db, ids.admin, { supplyId: ids.supply, quantity: 3 });
    const out = await move("DESCARTE", 2, { reason: "x", discardReason: "OUTRO" });
    expect(await reverse(out.id)).toMatchObject({ balanceAfter: 3 });
    expect(await reverse(start.id)).toMatchObject({ balanceAfter: 0 });
    await intact();
  });

  it("só uma vez, mesmo em envios simultâneos; estorno não é estornado", async () => {
    await move("ENTRADA_COMPRA", 10);
    const entry = await move("ENTRADA_COMPRA", 2);
    const results = await Promise.allSettled([reverse(entry.id), reverse(entry.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await failsWith(reverse(entry.id), "CONFLITO");
    const undo = await db.stockMovement.findFirstOrThrow({ where: { type: "ESTORNO" } });
    await failsWith(reverse(undo.id), "DADOS_INVALIDOS");
    expect(await quantity()).toBe(10);
  });

  it("recusa quando o saldo ficaria negativo, sem justificativa, inexistente ou por técnico", async () => {
    const entry = await move("ENTRADA_COMPRA", 2);
    await move("SAIDA_OUTRA", 1, { reason: "x" });
    await failsWith(reverse(entry.id), "ESTOQUE_INSUFICIENTE");
    await failsWith(reverse(entry.id, ids.admin, " "), "DADOS_INVALIDOS", "reason");
    await failsWith(reverse(999_999), "NAO_ENCONTRADO");
    await failsWith(reverse(entry.id, ids.tech), "SEM_PERMISSAO");
  });
});

describe("histórico", () => {
  async function scenario() {
    const other = (await createSupply(db, ids.admin, { manufacturerId: ids.hp, code: "B2", color: "PRETO" })).id;
    await move("ENTRADA_COMPRA", 5, { notes: "NF 100" }, ids.tech, mar(1, 12));
    await move("SAIDA_OUTRA", 1, { reason: "evento externo" }, ids.admin, mar(5, 12));
    await move("ENTRADA_COMPRA", 9, { supplyId: other }, ids.tech, mar(10, 12));
    return { other };
  }
  const list = async (query: Record<string, string>) => (await listMovements(db, parseMovementFilters(query))).items.map((m) => `${m.supply.code} ${m.type} ${m.quantity}`);

  it("ordena e filtra por modelo, tipo, período, responsável e pesquisa", async () => {
    const { other } = await scenario();
    const all = ["B2 ENTRADA_COMPRA 9", "A1 SAIDA_OUTRA 1", "A1 ENTRADA_COMPRA 5"];
    expect(await list({})).toEqual(all);
    expect(await list({ ordem: "antigas" })).toEqual([...all].reverse());
    expect(await list({ ordem: "quantidade" })).toEqual(["B2 ENTRADA_COMPRA 9", "A1 ENTRADA_COMPRA 5", "A1 SAIDA_OUTRA 1"]);
    expect(await list({ suprimento: String(other) })).toEqual([all[0]]);
    expect(await list({ tipo: "SAIDA_OUTRA" })).toEqual([all[1]]);
    expect(await list({ de: "2026-03-05", ate: "2026-03-05" })).toEqual([all[1]]);
    expect(await list({ responsavel: String(ids.admin) })).toEqual([all[1]]);
    expect(await list({ q: "externo" })).toEqual([all[1]]);
    expect(await list({ q: "nf 100" })).toEqual([all[2]]);
    expect(await list({ pr: "PR-2026-0001" })).toEqual([]);
  });

  it("filtros vão e voltam pelo endereço; valor inválido é ignorado", () => {
    const filters = parseMovementFilters({ q: "x", tipo: "DESCARTE", de: "2026-03-01", ordem: "antigas", pagina: "3", pr: "pr-2026-0007", setor: "2", impressora: "4" });
    expect(movementFiltersToQuery(filters)).toBe("?q=x&tipo=DESCARTE&impressora=4&setor=2&pr=PR-2026-0007&de=2026-03-01&ordem=antigas&pagina=3");
    expect(parseMovementFilters({ tipo: "x", de: "2026-02-30", pr: "abc", ordem: "x" })).toMatchObject({ type: null, from: null, ticket: null, order: "recentes" });
  });
});
