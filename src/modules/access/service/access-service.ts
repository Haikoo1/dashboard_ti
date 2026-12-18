// Cadastro de acessos: criar, editar, arquivar e reativar. Nada é apagado.
//
// - Quem pode escrever, e o que a tela pode ver, vem de domain/rules.ts (a decisão D2 mora lá).
// - Toda operação que escreve começa travando a linha do acesso (FOR UPDATE): a ordem de travas é
//   sempre acessos, depois acesso_segredos. Editar usa também o bloqueio otimista (expectedUpdatedAt).
// - Um evento de auditoria por operação, na mesma transação. Sem valores de campo, só os nomes.
// - Os retornos usam ACCESS_SELECT: a senha cifrada não existe nesta tabela e nunca é lida aqui.
import type { PrismaClient } from "@/generated/prisma/client";
import { assertVaultAllowed } from "../domain/identity-trust";
import { AccessError, CHANGE_FIELDS, canWriteAccess, type AccessField } from "../domain/rules";
import { accessSchema, type AccessInput } from "../domain/schemas";
import { recordEvent } from "./events";
import { guarded } from "./guard";
import { storeSecret } from "./internal/secret-store";
import { parseSecret } from "./secret-service";
import { ACCESS_SELECT, assertFresh, loadActor, lockWritable, parse, parseId, type AccessRecord, type Options, type Tx } from "./shared";

/** FOR SHARE: uma desativação simultânea da categoria espera esta transação terminar. */
async function requireActiveCategory(tx: Tx, categoryId: number) {
  const rows = await tx.$queryRaw<{ active: boolean }[]>`SELECT ativo AS active FROM acesso_categorias WHERE id = ${categoryId} FOR SHARE`;
  if (!rows[0]?.active) throw new AccessError("DADOS_INVALIDOS", "Escolha uma categoria ativa.", "categoryId");
}

/**
 * Cria o acesso. A senha (opcional) entra na MESMA transação, nesta ordem: cria o acesso sem
 * senha, cifra com o id gerado e grava em acesso_segredos. Se algo falha, nada fica gravado.
 */
export function createAccess(db: PrismaClient, actorId: number, input: AccessInput, options: { secret?: string } = {}): Promise<AccessRecord> {
  return guarded(db, { actorId }, async () => {
    const data = parse(accessSchema, input);
    const plain = options.secret === undefined || options.secret === "" ? null : parseSecret(options.secret);
    return db.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      if (!canWriteAccess(actor, data)) throw new AccessError("SEM_PERMISSAO", "Você não pode cadastrar acessos.");
      await requireActiveCategory(tx, data.categoryId);
      const ctx = plain === null ? null : await assertVaultAllowed(tx);
      const created = await tx.access.create({ data: { ...data, createdById: actorId, updatedById: actorId }, select: ACCESS_SELECT });
      await recordEvent(tx, created.id, actorId, "CRIADO");
      if (plain !== null && ctx !== null) {
        await storeSecret(tx, ctx, created.id, actorId, plain);
        await recordEvent(tx, created.id, actorId, "SENHA_DEFINIDA");
      }
      return created;
    });
  });
}

/** Edita os dados do acesso (não a senha). Acesso arquivado não é editado: reative antes. */
export function updateAccess(db: PrismaClient, actorId: number, input: AccessInput & { id: number; expectedUpdatedAt: Date }): Promise<AccessRecord> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    if (!(input.expectedUpdatedAt instanceof Date)) throw new AccessError("DADOS_INVALIDOS", "Atualize a página e tente de novo.");
    const parsed = parse(accessSchema, input);
    return db.$transaction(async (tx) => {
      const { actor, current } = await lockWritable(tx, actorId, id);
      // O formulário não pergunta mais quem lê: na edição vale o que já está gravado.
      const data = { ...parsed, visibility: parsed.visibility ?? current.visibility };
      if (!canWriteAccess(actor, data)) throw new AccessError("SEM_PERMISSAO", "Você não tem permissão para esta operação.");
      if (current.status !== "ATIVO") throw new AccessError("CONFLITO", "Este acesso está arquivado. Reative antes de editar.");
      assertFresh(current.updatedAt, input.expectedUpdatedAt);
      if (data.categoryId !== current.categoryId) await requireActiveCategory(tx, data.categoryId);
      const changed = (Object.keys(CHANGE_FIELDS) as AccessField[]).filter((field) => data[field] !== current[field]);
      if (changed.length === 0) return current;
      const updated = await tx.access.update({ where: { id }, data: { ...data, updatedById: actorId }, select: ACCESS_SELECT });
      await recordEvent(tx, id, actorId, "EDITADO", changed);
      return updated;
    });
  });
}

/** Arquiva: o acesso sai das listas comuns e deixa de aceitar edição e troca de senha. A senha guardada continua (apague-a à parte, se quiser). */
export function archiveAccess(db: PrismaClient, actorId: number, input: { id: number; expectedUpdatedAt?: Date }, options: Options = {}): Promise<AccessRecord> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      const { current } = await lockWritable(tx, actorId, id);
      if (current.status !== "ATIVO") throw new AccessError("CONFLITO", "Este acesso já está arquivado.");
      assertFresh(current.updatedAt, input.expectedUpdatedAt);
      const updated = await tx.access.update({
        where: { id },
        data: { status: "ARQUIVADO", archivedAt: options.now ?? new Date(), archivedById: actorId, updatedById: actorId },
        select: ACCESS_SELECT,
      });
      await recordEvent(tx, id, actorId, "ARQUIVADO");
      return updated;
    });
  });
}

/** Reativa um acesso arquivado. A categoria pode ter sido desativada nesse meio tempo: não impede. */
export function reactivateAccess(db: PrismaClient, actorId: number, input: { id: number; expectedUpdatedAt?: Date }): Promise<AccessRecord> {
  return guarded(db, { actorId, accessId: input?.id }, async () => {
    const id = parseId(input?.id);
    return db.$transaction(async (tx) => {
      const { current } = await lockWritable(tx, actorId, id);
      if (current.status !== "ARQUIVADO") throw new AccessError("CONFLITO", "Este acesso já está ativo.");
      assertFresh(current.updatedAt, input.expectedUpdatedAt);
      const updated = await tx.access.update({
        where: { id },
        data: { status: "ATIVO", archivedAt: null, archivedById: null, updatedById: actorId },
        select: ACCESS_SELECT,
      });
      await recordEvent(tx, id, actorId, "REATIVADO");
      return updated;
    });
  });
}
