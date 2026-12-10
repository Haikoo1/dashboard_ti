// INTERNO do cofre: grava a senha cifrada. NÃO exporte pela API do service e não importe de fora.
//
// Esta função NÃO confere permissão nem estado do acesso: quem chama já fez isso (lockWritable) e
// já passou pela trava (assertVaultAllowed). Por isso só secret-service.ts e access-service.ts
// podem importá-la (regra de lint em eslint.config.mjs). Uma tela ou action que gravasse senha por
// aqui pularia a autorização.
import { encryptSecret, type VaultContext } from "../../domain/crypto";
import { AccessError } from "../../domain/rules";
import type { Tx } from "../shared";

/** Nome do campo na cifragem (entra no AAD): o mesmo na hora de cifrar e de revelar. */
export const SECRET_FIELD = "senha";

/** Mesmo formato que o banco exige (CHECK acesso_segredos_formato_chk). */
export const CIPHER_FORMAT = /^v1:[0-9a-f]{8}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{21}[AQgw]:[A-Za-z0-9_-]+$/;
export const MAX_CIPHER_LENGTH = 6000;

/**
 * Cifra com o id do acesso e grava (cria ou troca). O formato do cifrado é conferido ANTES de
 * gravar: se o banco recusasse por CHECK, o erro dele mostraria a linha recusada.
 */
export async function storeSecret(tx: Tx, ctx: VaultContext, accessId: number, actorId: number, plain: string): Promise<void> {
  const encrypted = encryptSecret(plain, ctx, accessId, SECRET_FIELD);
  if (encrypted.length > MAX_CIPHER_LENGTH || !CIPHER_FORMAT.test(encrypted)) {
    throw new AccessError("FALHA_GRAVACAO", "Não foi possível cifrar a senha. Tente de novo.");
  }
  // A data da senha é preenchida pelo banco (gatilho): nunca é enviada daqui.
  await tx.accessSecret.upsert({
    where: { accessId },
    create: { accessId, encrypted, updatedById: actorId },
    update: { encrypted, updatedById: actorId },
  });
}
