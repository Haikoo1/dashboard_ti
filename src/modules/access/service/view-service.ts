// Abrir o detalhe de um acesso. Aqui, e só aqui, o detalhe é lido: confere o perfil, trata quem não
// pode ver como "inexistente" e GRAVA o evento CONSULTADO (decisão D5). Nunca lê a senha cifrada:
// só informa se existe senha, quando e quem a trocou.
import type { PrismaClient } from "@/generated/prisma/client";
import { CONSULT_DEDUPE_MS } from "../domain/rules";
import { recordEvent } from "./events";
import { guarded } from "./guard";
import { loadViewable, parseId, recentEvents, type AccessRecord } from "./shared";

type Person = { id: number; name: string };

export type AccessDetail = AccessRecord & {
  category: { id: number; name: string; active: boolean };
  createdBy: Person;
  updatedBy: Person;
  archivedBy: Person | null;
  hasSecret: boolean;
  secretUpdatedAt: Date | null;
  secretUpdatedBy: Person | null;
};

/** Abre o acesso e registra CONSULTADO (um só evento por pessoa e acesso dentro de CONSULT_DEDUPE_MS). */
export function openAccess(db: PrismaClient, actorId: number, input: { id: number }): Promise<AccessDetail> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      const { access: row } = await loadViewable(tx, actorId, id);
      // Leituras em SEQUÊNCIA, uma por vez: dentro de transação, um select com várias relações faz o
      // Prisma disparar subconsultas em paralelo na mesma conexão (o driver pg avisa que isso será proibido).
      const category = await tx.accessCategory.findUniqueOrThrow({ where: { id: row.categoryId }, select: { id: true, name: true, active: true } });
      // Metadados da senha com select explícito: a coluna do cifrado NÃO entra aqui.
      const secret = await tx.accessSecret.findUnique({ where: { accessId: id }, select: { updatedAt: true, updatedById: true } });
      const wanted = [row.createdById, row.updatedById, row.archivedById, secret?.updatedById].filter((v): v is number => v !== null && v !== undefined);
      const people = new Map((await tx.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true } })).map((p) => [p.id, p]));
      const person = (pid: number): Person => people.get(pid) ?? { id: pid, name: "Usuário removido" };
      const recent = await recentEvents(tx, { actorId, accessId: id, type: "CONSULTADO", windowMs: CONSULT_DEDUPE_MS });
      if (recent === 0) await recordEvent(tx, id, actorId, "CONSULTADO");
      return {
        ...row,
        category,
        createdBy: person(row.createdById),
        updatedBy: person(row.updatedById),
        archivedBy: row.archivedById === null ? null : person(row.archivedById),
        hasSecret: secret !== null,
        secretUpdatedAt: secret?.updatedAt ?? null,
        secretUpdatedBy: secret ? person(secret.updatedById) : null,
      };
    });
  });
}
