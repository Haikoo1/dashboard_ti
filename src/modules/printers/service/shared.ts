// Apoio comum aos services do módulo de impressoras.
import { Prisma, type Printer, type User } from "@/generated/prisma/client";
import type { z } from "zod";
import { PrinterError, canOperatePrinters, canRegisterPrinters } from "../domain/rules";

export type Tx = Prisma.TransactionClient;

export function parse<S extends z.ZodType>(schema: S, value: unknown, field?: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new PrinterError("DADOS_INVALIDOS", issue.message, issue.path[0]?.toString() ?? field);
}

async function loadActor(tx: Tx, actorId: number): Promise<User> {
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor?.active) throw new PrinterError("USUARIO_INVALIDO", "Usuário não encontrado ou inativo.");
  return actor;
}

export async function loadRegistrar(tx: Tx, actorId: number): Promise<User> {
  const actor = await loadActor(tx, actorId);
  if (!canRegisterPrinters(actor.role)) throw new PrinterError("SEM_PERMISSAO", "Somente administradores podem alterar o cadastro.");
  return actor;
}

export async function loadOperator(tx: Tx, actorId: number): Promise<User> {
  const actor = await loadActor(tx, actorId);
  if (!canOperatePrinters(actor.role)) throw new PrinterError("SEM_PERMISSAO", "Somente a equipe de TI pode fazer esta operação.");
  return actor;
}

/** Trava a impressora até o fim da transação: operações sobre ela passam uma de cada vez. */
export async function lockPrinter(tx: Tx, id: number, expectedUpdatedAt?: Date): Promise<Printer> {
  const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM impressoras WHERE id = ${id} FOR UPDATE`;
  if (locked.length === 0) throw new PrinterError("NAO_ENCONTRADO", "Impressora não encontrada.");
  const printer = await tx.printer.findUniqueOrThrow({ where: { id } });
  if (printer.excludedAt) throw new PrinterError("NAO_ENCONTRADO", "Impressora excluída.");
  if (expectedUpdatedAt && printer.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
    throw new PrinterError("CONFLITO", "A impressora foi alterada por outra pessoa. Confira a versão atual.");
  }
  return printer;
}

/** Duas gravações simultâneas podem passar pela conferência prévia: o índice único decide. */
export async function guardUnique<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new PrinterError("DUPLICADO", "Já existe um cadastro com esses dados.");
    }
    throw e;
  }
}
