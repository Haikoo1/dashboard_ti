// Auditoria do cofre: um evento por operação, gravado na MESMA transação da operação.
// O evento nunca leva valor de campo, senha nem cifrado: só o tipo, quem e (na edição) os NOMES
// dos campos alterados, de uma lista fechada que o banco também confere.
import type { AccessEventType } from "@/generated/prisma/enums";
import { CHANGE_FIELDS, type AccessField } from "../domain/rules";
import type { Tx } from "./shared";

export async function recordEvent(tx: Tx, accessId: number, actorId: number, type: AccessEventType, changed: readonly AccessField[] = []): Promise<void> {
  // `changes` omitido (nunca Prisma.JsonNull, que grava 'null' e o banco recusa).
  await tx.accessEvent.create({
    data: { accessId, actorId, type, ...(changed.length > 0 ? { changes: changed.map((f) => CHANGE_FIELDS[f]) } : {}) },
  });
}
