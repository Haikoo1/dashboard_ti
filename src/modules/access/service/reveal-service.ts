// Revelar a senha e registrar a cópia. ÚNICO lugar que lê a senha cifrada e decifra.
//
// - Só com a trava de identidade aberta (assertVaultAllowed, com o cliente da própria transação):
//   o banco REAL só revela com sessão de login válida.
// - A action exige, antes, a senha do login digitada de novo (modules/auth/reauth.ts).
// - A senha em texto puro sai somente no retorno de revealSecret, DEPOIS de o evento SENHA_REVELADA
//   ter sido gravado e a transação confirmada. Se a auditoria falha, nada é entregue.
// - Cada pessoa tem limite de revelações e de cópias por minuto (freia a raspagem em massa).
// - Quem chama (Server Action da T5) não pode registrar a senha, devolvê-la em erro nem colocá-la em
//   cache: ela vai direto ao navegador de quem pediu, sob demanda.
import type { PrismaClient } from "@/generated/prisma/client";
import { decryptSecret } from "../domain/crypto";
import { assertVaultAllowed } from "../domain/identity-trust";
import { AccessError, COPY_LIMIT, REVEAL_LIMIT } from "../domain/rules";
import { recordEvent } from "./events";
import { guarded } from "./guard";
import { SECRET_FIELD } from "./secret-service";
import { enforceLimit, loadViewable, parseId } from "./shared";

export type RevealedSecret = { accessId: number; secret: string };

export function revealSecret(db: PrismaClient, actorId: number, input: { id: number }): Promise<RevealedSecret> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      const { access } = await loadViewable(tx, actorId, id);
      if (access.status !== "ATIVO") throw new AccessError("CONFLITO", "Este acesso está arquivado. Reative-o para consultar a senha.");
      const ctx = await assertVaultAllowed(tx);
      await enforceLimit(tx, actorId, "SENHA_REVELADA", REVEAL_LIMIT);
      const row = await tx.accessSecret.findUnique({ where: { accessId: id }, select: { encrypted: true } });
      if (!row) throw new AccessError("NAO_ENCONTRADO", "Este acesso não tem senha guardada.");
      const secret = decryptSecret(row.encrypted, ctx, id, SECRET_FIELD);
      await recordEvent(tx, id, actorId, "SENHA_REVELADA");
      return { accessId: id, secret };
    });
  });
}

/**
 * A tela copiou a senha para a área de transferência: registra SENHA_COPIADA. É um aviso do
 * navegador (quem controla o navegador pode não avisar); o registro confiável é o SENHA_REVELADA.
 */
export function recordSecretCopy(db: PrismaClient, actorId: number, input: { id: number }): Promise<{ accessId: number }> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      const { access } = await loadViewable(tx, actorId, id);
      if (access.status !== "ATIVO") throw new AccessError("CONFLITO", "Este acesso está arquivado. Reative-o para consultar a senha.");
      await assertVaultAllowed(tx);
      await enforceLimit(tx, actorId, "SENHA_COPIADA", COPY_LIMIT);
      if (!(await tx.accessSecret.findUnique({ where: { accessId: id }, select: { accessId: true } }))) throw new AccessError("NAO_ENCONTRADO", "Este acesso não tem senha guardada.");
      await recordEvent(tx, id, actorId, "SENHA_COPIADA");
      return { accessId: id };
    });
  });
}
