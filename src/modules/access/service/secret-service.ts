// Senha guardada do acesso: definir, trocar e apagar. Único lugar do cadastro que cifra.
//
// - A senha só existe em texto puro dentro destas funções: é validada, cifrada e descartada.
// - Só o banco que passou pela trava (assertVaultAllowed) cifra: o banco REAL recusa até haver
//   autenticação confiável (Etapa 12).
// - Ordem de travas fixa: acessos (FOR UPDATE), depois acesso_segredos.
// - Nada daqui sai com a senha: nem no retorno, nem no erro, nem no log, nem na auditoria.
import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_SECRET_BYTES } from "../domain/crypto";
import { assertVaultAllowed } from "../domain/identity-trust";
import { AccessError } from "../domain/rules";
import { recordEvent } from "./events";
import { guarded } from "./guard";
import { storeSecret } from "./internal/secret-store";
import { lockWritable, parseId } from "./shared";

export { SECRET_FIELD } from "./internal/secret-store";

/** Mensagens fixas: nunca repetem o que foi digitado. */
export function parseSecret(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) throw new AccessError("DADOS_INVALIDOS", "Informe a senha.", "secret");
  if (!value.isWellFormed() || value.includes("\u0000")) throw new AccessError("DADOS_INVALIDOS", "A senha tem caracteres inválidos.", "secret");
  if (Buffer.byteLength(value, "utf8") > MAX_SECRET_BYTES) throw new AccessError("DADOS_INVALIDOS", `A senha pode ter no máximo ${MAX_SECRET_BYTES} bytes.`, "secret");
  return value;
}

export type SecretResult = { accessId: number; replaced: boolean };

/** Define a primeira senha ou troca a atual. O acesso precisa estar ativo. */
export function setAccessSecret(db: PrismaClient, actorId: number, input: { id: number; secret: string }): Promise<SecretResult> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    const plain = parseSecret(input.secret);
    return db.$transaction(async (tx) => {
      const { current } = await lockWritable(tx, actorId, id);
      if (current.status !== "ATIVO") throw new AccessError("CONFLITO", "Reative o acesso antes de guardar uma senha.");
      const ctx = await assertVaultAllowed(tx);
      const replaced = (await tx.accessSecret.findUnique({ where: { accessId: id }, select: { accessId: true } })) !== null;
      await storeSecret(tx, ctx, id, actorId, plain);
      await recordEvent(tx, id, actorId, replaced ? "SENHA_ALTERADA" : "SENHA_DEFINIDA");
      return { accessId: id, replaced };
    });
  });
}

/** Apaga a senha guardada (o acesso continua). Vale também para acesso arquivado. */
export function clearAccessSecret(db: PrismaClient, actorId: number, input: { id: number }): Promise<{ accessId: number }> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      await lockWritable(tx, actorId, id);
      const { count } = await tx.accessSecret.deleteMany({ where: { accessId: id } });
      if (count === 0) throw new AccessError("NAO_ENCONTRADO", "Este acesso não tem senha guardada.");
      await recordEvent(tx, id, actorId, "SENHA_APAGADA");
      return { accessId: id };
    });
  });
}
