// Apoio comum aos services da Base de Conhecimento.
import { Prisma, type User } from "@/generated/prisma/client";
import type { z } from "zod";
import { KnowledgeError } from "../domain/rules";

export type Tx = Prisma.TransactionClient;
export type Options = { now?: Date };

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new KnowledgeError("DADOS_INVALIDOS", issue.message, issue.path[0]?.toString());
}

export async function loadActor(tx: Tx, actorId: number): Promise<User> {
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor?.active) throw new KnowledgeError("USUARIO_INVALIDO", "Usuário não encontrado ou inativo.");
  return actor;
}

/** Duas gravações simultâneas podem passar pela conferência prévia: o índice único decide. */
export async function guardUnique<T>(operation: Promise<T>, message: string, field?: string): Promise<T> {
  try {
    return await operation;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new KnowledgeError("DUPLICADO", message, field);
    throw e;
  }
}
