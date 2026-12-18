// Único ponto que altera saldo de estoque. Toda alteração é uma movimentação,
// gravada na mesma transação e com a linha de estoque travada. As permissões e
// as regras de cada operação ficam em quem chama.
import type { Prisma, StockMovement, SupplyStock } from "@/generated/prisma/client";
import type { DiscardReason, StockMovementType } from "@/generated/prisma/enums";
import { MAX_STOCK, SupplyError, movementDirection, type DirectedMovementType } from "../domain/rules";

type Tx = Prisma.TransactionClient;

export type MovementInput = {
  supplyId: number;
  type: DirectedMovementType;
  quantity: number;
  actorId: number;
  reason?: string | null;
  discardReason?: DiscardReason | null;
  destination?: string | null;
  printerId?: number | null;
  /** Setor da impressora no momento da movimentação. */
  sectorId?: number | null;
  ticketId?: number | null;
  installationId?: number | null;
  notes?: string | null;
  now?: Date;
};

/** Trava o estoque do suprimento até o fim da transação: movimentações passam uma de cada vez. */
export async function lockStock(tx: Tx, supplyId: number): Promise<SupplyStock> {
  const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM estoque_suprimentos WHERE suprimento_id = ${supplyId} FOR UPDATE`;
  if (locked.length === 0) throw new SupplyError("NAO_ENCONTRADO", "Estoque do suprimento não encontrado.", "supplyId");
  return tx.supplyStock.findUniqueOrThrow({ where: { supplyId } });
}

export async function postMovement(tx: Tx, input: MovementInput): Promise<StockMovement> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_STOCK) {
    throw new SupplyError("DADOS_INVALIDOS", "Informe uma quantidade inteira maior que zero.", "quantity");
  }
  return write(tx, input, movementDirection(input.type));
}

/** Movimentação inversa, ligada à original: mesma quantidade, sentido contrário. */
export async function postReversal(tx: Tx, original: StockMovement, input: { actorId: number; reason: string; now?: Date }): Promise<StockMovement> {
  const { supplyId, quantity, printerId, sectorId, ticketId, installationId } = original;
  const direction = original.balanceAfter > original.balanceBefore ? -1 : 1;
  return write(tx, { ...input, type: "ESTORNO", reversesId: original.id, supplyId, quantity, printerId, sectorId, ticketId, installationId }, direction);
}

type Entry = Omit<MovementInput, "type"> & { type: StockMovementType; reversesId?: number };

async function write(tx: Tx, { now = new Date(), ...input }: Entry, direction: 1 | -1): Promise<StockMovement> {
  const stock = await lockStock(tx, input.supplyId);
  const balanceAfter = stock.quantity + direction * input.quantity;
  if (balanceAfter < 0) {
    throw new SupplyError("ESTOQUE_INSUFICIENTE", `Estoque insuficiente: há ${stock.quantity} e a saída pede ${input.quantity}.`, "quantity");
  }
  if (balanceAfter > MAX_STOCK) throw new SupplyError("DADOS_INVALIDOS", "A entrada ultrapassa o saldo máximo permitido.", "quantity");

  // Toner excluído não ganha saldo (estorno ou anulação antiga): ele ficaria invisível.
  if (direction === 1) {
    const { excludedAt } = await tx.tonerModel.findUniqueOrThrow({ where: { id: input.supplyId }, select: { excludedAt: true } });
    if (excludedAt) throw new SupplyError("DADOS_INVALIDOS", "Este toner foi excluído e não recebe mais saldo.", "supplyId");
  }

  // A movimentação vem antes do saldo: o banco exige que ela parta do saldo atual.
  const movement = await tx.stockMovement.create({
    data: { ...input, balanceBefore: stock.quantity, balanceAfter, createdAt: now },
  });
  await tx.supplyStock.update({ where: { id: stock.id }, data: { quantity: balanceAfter, lastMovementAt: now } });
  return movement;
}
