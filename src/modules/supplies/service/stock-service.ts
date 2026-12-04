// Configuração do estoque (mínimo, unidade, local) e saldo inicial: só administradores.
// O saldo só muda pelo stock-ledger.
import type { PrismaClient, StockMovement, SupplyStock } from "@/generated/prisma/client";
import type { SupplyChanges } from "../domain/events";
import { SupplyError } from "../domain/rules";
import { initialBalanceSchema, stockConfigSchema, type InitialBalanceInput, type StockConfigInput } from "../domain/schemas";
import { loadRegistrar, parse } from "./shared";
import { lockStock, postMovement } from "./stock-ledger";

export async function configureStock(db: PrismaClient, actorId: number, input: StockConfigInput & { expectedUpdatedAt?: Date }): Promise<SupplyStock> {
  const { supplyId, ...data } = parse(stockConfigSchema, input);
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    const current = await lockStock(tx, supplyId);
    if (input.expectedUpdatedAt && input.expectedUpdatedAt.getTime() !== current.updatedAt.getTime()) {
      throw new SupplyError("CONFLITO", "O estoque foi alterado por outra pessoa. Confira a versão atual.");
    }
    const changes: SupplyChanges = {};
    const compare = (key: keyof SupplyChanges, before: string | number | null, after: string | number | null) => {
      if (before !== after) changes[key] = { de: before, para: after };
    };
    compare("minimo", current.minimum, data.minimum);
    compare("unidade", current.unit, data.unit);
    compare("local", current.location, data.location);
    if (Object.keys(changes).length === 0) return current;
    await tx.supplyEvent.create({ data: { supplyId, actorId, type: "ESTOQUE_CONFIGURADO", changes } });
    return tx.supplyStock.update({ where: { id: current.id }, data });
  });
}

/** Quantidade já existente na prateleira quando o controle começa. Uma única vez por suprimento. */
export async function registerInitialBalance(db: PrismaClient, actorId: number, input: InitialBalanceInput): Promise<StockMovement> {
  const { supplyId, quantity, notes } = parse(initialBalanceSchema, input);
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    await lockStock(tx, supplyId);
    if (await tx.stockMovement.findFirst({ where: { supplyId }, select: { id: true } })) {
      throw new SupplyError("CONFLITO", "Este suprimento já tem movimentações: o saldo inicial só pode ser registrado antes da primeira.");
    }
    return postMovement(tx, { supplyId, type: "SALDO_INICIAL", quantity, actorId, notes });
  });
}
