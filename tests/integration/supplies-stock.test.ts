// Núcleo atômico do estoque de suprimentos contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer } from "@/modules/printers/service/catalog-service";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { checkSupplyIntegrity } from "@/modules/supplies/queries/integrity";
import { postMovement, type MovementInput } from "@/modules/supplies/service/stock-ledger";
import { createSupply as createTonerModel, updateSupply as updateTonerModel } from "@/modules/supplies/service/supply-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

let ids: { admin: number; hp: number; supply: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const admin = (await db.user.create({ data: { name: "Ana", email: "ana@teste.local", role: "ADMIN", sectorId: ti.id } })).id;
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const supply = (await createTonerModel(db, admin, { manufacturerId: hp, code: "cf258a", color: "PRETO" })).id;
  ids = { admin, hp, supply };
});

const move = (type: MovementInput["type"], quantity: number, extra: Partial<MovementInput> = {}) =>
  db.$transaction((tx) => postMovement(tx, { supplyId: ids.supply, type, quantity, actorId: ids.admin, ...extra }));

const stock = () => db.supplyStock.findUniqueOrThrow({ where: { supplyId: ids.supply } });
const failsWith = (promise: Promise<unknown>, code: SupplyError["code"]) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.code === code);
const intact = async () => expect((await checkSupplyIntegrity(db)).problems).toEqual([]);

describe("cadastro do modelo", () => {
  it("nasce com nome igual ao código e estoque zerado, sem movimentação", async () => {
    expect(await db.tonerModel.findUniqueOrThrow({ where: { id: ids.supply } })).toMatchObject({ name: "CF258A", type: "TONER" });
    expect(await stock()).toMatchObject({ quantity: 0, minimum: 0, unit: "unidade", lastMovementAt: null });
    expect(await db.stockMovement.count()).toBe(0);
    await intact();
  });

  it("mudar o código acompanha o nome que ainda era o código", async () => {
    const updated = await updateTonerModel(db, ids.admin, { id: ids.supply, manufacturerId: ids.hp, code: "cf258x", color: "PRETO", active: true });
    expect(updated.name).toBe("CF258X");
    await db.tonerModel.update({ where: { id: ids.supply }, data: { name: "Toner preto" } });
    const again = await updateTonerModel(db, ids.admin, { id: ids.supply, manufacturerId: ids.hp, code: "cf258y", color: "PRETO", active: true });
    expect(again.name).toBe("Toner preto");
  });
});

describe("movimentação", () => {
  it("entrada e saída gravam saldo anterior e posterior e atualizam o estoque", async () => {
    await move("ENTRADA_COMPRA", 5, { now: mar(10, 9) });
    const out = await move("SAIDA_OUTRA", 2, { reason: "Uso externo", now: mar(11, 9) });
    expect(out).toMatchObject({ quantity: 2, balanceBefore: 5, balanceAfter: 3 });
    expect(await stock()).toMatchObject({ quantity: 3, lastMovementAt: mar(11, 9) });
    await intact();
  });

  it("saída maior que o saldo é recusada e nada é gravado", async () => {
    await move("ENTRADA_COMPRA", 1);
    await failsWith(move("SAIDA_OUTRA", 2, { reason: "x" }), "ESTOQUE_INSUFICIENTE");
    expect((await stock()).quantity).toBe(1);
    expect(await db.stockMovement.count()).toBe(1);
  });

  it("quantidade zero, negativa, fracionada ou enorme é recusada", async () => {
    for (const quantity of [0, -1, 1.5, Number.NaN, 10_000_000_000]) await failsWith(move("ENTRADA_COMPRA", quantity), "DADOS_INVALIDOS");
    expect(await db.stockMovement.count()).toBe(0);
  });

  it("suprimento inexistente é recusado", async () => {
    await failsWith(move("ENTRADA_COMPRA", 1, { supplyId: 999_999 }), "NAO_ENCONTRADO");
  });

  it("falha depois da movimentação desfaz tudo", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await postMovement(tx, { supplyId: ids.supply, type: "ENTRADA_COMPRA", quantity: 4, actorId: ids.admin });
        throw new Error("falha posterior");
      }),
    ).rejects.toThrow("falha posterior");
    expect((await stock()).quantity).toBe(0);
    expect(await db.stockMovement.count()).toBe(0);
  });

  it("várias movimentações na mesma transação encadeiam os saldos", async () => {
    await db.$transaction(async (tx) => {
      await postMovement(tx, { supplyId: ids.supply, type: "ENTRADA_COMPRA", quantity: 3, actorId: ids.admin });
      await postMovement(tx, { supplyId: ids.supply, type: "SAIDA_OUTRA", quantity: 1, actorId: ids.admin, reason: "x" });
    });
    expect((await stock()).quantity).toBe(2);
    await intact();
  });
});

describe("concorrência", () => {
  it("duas saídas simultâneas da última unidade: só uma passa", async () => {
    await move("ENTRADA_COMPRA", 1);
    const results = await Promise.allSettled([move("SAIDA_OUTRA", 1, { reason: "a" }), move("SAIDA_OUTRA", 1, { reason: "b" })]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "ESTOQUE_INSUFICIENTE" });
    expect((await stock()).quantity).toBe(0);
    await intact();
  });

  it("entradas e saídas em paralelo não perdem atualização", async () => {
    await move("ENTRADA_COMPRA", 10);
    await Promise.all([
      ...Array.from({ length: 6 }, () => move("ENTRADA_REPOSICAO", 2)),
      ...Array.from({ length: 6 }, () => move("SAIDA_OUTRA", 1, { reason: "x" })),
    ]);
    expect((await stock()).quantity).toBe(16);
    expect(await db.stockMovement.count()).toBe(13);
    await intact();
  });
});

describe("garantias do banco", () => {
  it("saldo editado sem movimentação é recusado", async () => {
    await expect(db.supplyStock.update({ where: { supplyId: ids.supply }, data: { quantity: 7 } })).rejects.toThrow();
    expect((await stock()).quantity).toBe(0);
  });

  it("movimentação não pode ser alterada nem apagada", async () => {
    const m = await move("ENTRADA_COMPRA", 1);
    await expect(db.stockMovement.update({ where: { id: m.id }, data: { quantity: 9 } })).rejects.toThrow();
    await expect(db.stockMovement.delete({ where: { id: m.id } })).rejects.toThrow();
  });
});

describe("conferência", () => {
  it("aponta modelo sem linha de estoque e data de última movimentação divergente", async () => {
    await move("ENTRADA_COMPRA", 1, { now: mar(10, 9) });
    await db.supplyStock.update({ where: { supplyId: ids.supply }, data: { lastMovementAt: mar(1, 9) } });
    await db.tonerModel.create({ data: { manufacturerId: ids.hp, code: "SEM-ESTOQUE", name: "Solto", color: "PRETO" } });
    const report = await checkSupplyIntegrity(db);
    expect(report).toMatchObject({ supplies: 2, movements: 1 });
    expect(report.problems.map((p) => [p.name, p.problems])).toEqual([
      ["HP CF258A", ["data da última movimentação não confere com o histórico"]],
      ["HP SEM-ESTOQUE", ["sem linha de estoque"]],
    ]);
  });
});
