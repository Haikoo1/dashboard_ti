// Entradas, saídas, ajuste de inventário e estorno. Nada é editado nem apagado:
// correção é sempre uma movimentação nova. O saldo só muda pelo stock-ledger.
import type { PrismaClient, StockMovement } from "@/generated/prisma/client";
import { canReverse, requiresActiveSupply } from "../domain/movements";
import { SupplyError } from "../domain/rules";
import { adjustmentSchema, movementSchema, reversalSchema, type AdjustmentInput, type MovementFormInput, type ReversalInput } from "../domain/schemas";
import { guardUnique, loadOperator, loadRegistrar, parse } from "./shared";
import { lockStock, postMovement, postReversal } from "./stock-ledger";

type Options = { now?: Date };

export async function registerMovement(db: PrismaClient, actorId: number, input: MovementFormInput, { now }: Options = {}): Promise<StockMovement> {
  const data = parse(movementSchema, input);
  return db.$transaction(async (tx) => {
    await loadOperator(tx, actorId);
    // Trava o cadastro para a desativação não passar no meio da entrada.
    await tx.$queryRaw`SELECT id FROM modelos_toner WHERE id = ${data.supplyId} FOR SHARE`;
    const supply = await tx.tonerModel.findUnique({ where: { id: data.supplyId } });
    if (!supply) throw new SupplyError("NAO_ENCONTRADO", "Suprimento não encontrado.", "supplyId");
    if (!supply.active && requiresActiveSupply(data.type)) {
      throw new SupplyError("DADOS_INVALIDOS", "Suprimento inativo não recebe compra nem reposição.", "type");
    }
    return postMovement(tx, { ...data, actorId, now });
  });
}

/** Inventário: informa o que foi contado; a diferença é calculada com o estoque travado. */
export async function adjustStock(db: PrismaClient, actorId: number, input: AdjustmentInput, { now }: Options = {}): Promise<StockMovement> {
  const { supplyId, counted, reason, notes } = parse(adjustmentSchema, input);
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    const stock = await lockStock(tx, supplyId);
    const difference = counted - stock.quantity;
    if (difference === 0) throw new SupplyError("DADOS_INVALIDOS", `O saldo já é ${stock.quantity}: não há o que ajustar.`, "counted");
    const type = difference > 0 ? "AJUSTE_ENTRADA" : "AJUSTE_SAIDA";
    return postMovement(tx, { supplyId, type, quantity: Math.abs(difference), actorId, reason, notes, now });
  });
}

export async function reverseMovement(db: PrismaClient, actorId: number, input: ReversalInput, { now }: Options = {}): Promise<StockMovement> {
  const { movementId, reason } = parse(reversalSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      const original = await tx.stockMovement.findUnique({ where: { id: movementId } });
      if (!original) throw new SupplyError("NAO_ENCONTRADO", "Movimentação não encontrada.");
      if (!canReverse(original)) {
        throw new SupplyError("DADOS_INVALIDOS", original.type === "ESTORNO" ? "Um estorno não pode ser estornado: registre uma nova movimentação." : "Movimentação de instalação só é desfeita anulando a instalação.");
      }
      await lockStock(tx, original.supplyId);
      if (await tx.stockMovement.findUnique({ where: { reversesId: original.id }, select: { id: true } })) {
        throw new SupplyError("CONFLITO", "Esta movimentação já foi estornada.");
      }
      return postReversal(tx, original, { actorId, reason, now });
    }),
  );
}
