// Apoio comum aos services de suprimentos.
import { Prisma, type User } from "@/generated/prisma/client";
import type { z } from "zod";
import { SupplyError, canOperateSupplies, canRegisterSupplies } from "../domain/rules";

export type Tx = Prisma.TransactionClient;

export function parse<S extends z.ZodType>(schema: S, value: unknown, field?: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new SupplyError("DADOS_INVALIDOS", issue.message, issue.path[0]?.toString() ?? field);
}

export async function loadOperator(tx: Tx, actorId: number): Promise<User> {
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor?.active) throw new SupplyError("USUARIO_INVALIDO", "Usuário não encontrado ou inativo.");
  if (!canOperateSupplies(actor.role)) throw new SupplyError("SEM_PERMISSAO", "Somente a equipe de TI movimenta o estoque.");
  return actor;
}

export async function loadRegistrar(tx: Tx, actorId: number): Promise<User> {
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor?.active) throw new SupplyError("USUARIO_INVALIDO", "Usuário não encontrado ou inativo.");
  if (!canRegisterSupplies(actor.role)) throw new SupplyError("SEM_PERMISSAO", "Esta operação é restrita a administradores.");
  return actor;
}

/** Duas gravações simultâneas podem passar pela conferência prévia: o índice único decide. */
export async function guardUnique<T>(operation: Promise<T>, field?: string): Promise<T> {
  try {
    return await operation;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new SupplyError("DUPLICADO", "Já existe um cadastro com esses dados.", field);
    }
    throw e;
  }
}
