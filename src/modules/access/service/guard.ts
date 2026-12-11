// Saída segura dos services do cofre: todo erro que sai daqui é um AccessError com mensagem FIXA.
//
// Por quê: quando o PostgreSQL recusa uma linha por CHECK, a mensagem do erro do Prisma (e o log do
// servidor) mostra a linha recusada, que pode conter a senha cifrada. Nada do que vem do banco,
// do Prisma ou da cripto é repassado ou registrado; só o nome e o código do erro.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { VaultError } from "../domain/crypto";
import { SECRETS_BLOCKED_MESSAGE } from "../domain/identity-trust";
import { AccessError, DENIAL_BY_ERROR, type DenialReason } from "../domain/rules";
import { MAX_ID, recentEvents } from "./shared";

export function toAccessError(e: unknown): AccessError {
  if (e instanceof AccessError) return e;
  if (e instanceof VaultError) {
    if (e.code === "SEGREDO_BLOQUEADO") return new AccessError("COFRE_FECHADO", SECRETS_BLOCKED_MESSAGE);
    if (e.code === "DADOS_INVALIDOS") return new AccessError("DADOS_INVALIDOS", "A senha informada não pode ser guardada.", "secret");
    if (e.code === "FALHA_DECIFRAR" || e.code === "CHAVE_DESCONHECIDA") {
      // Cifrado adulterado, copiado de outro acesso ou feito com uma chave que não está mais no chaveiro.
      console.error("[acessos] falha ao abrir a senha guardada", { name: e.name, code: e.code });
      return new AccessError("FALHA_COFRE", "Não foi possível abrir a senha guardada. Se a chave do cofre mudou, avise a TI.");
    }
    return new AccessError("COFRE_FECHADO", "A chave do cofre está ausente ou inválida neste ambiente. Confira as variáveis de ambiente.");
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return new AccessError("DUPLICADO", "Já existe um registro igual.");
    if (e.code === "P2034") return new AccessError("CONFLITO", "Outra pessoa alterou o acesso ao mesmo tempo. Tente de novo.");
  }
  // Gatilho do banco que recusa mudar um acesso que acabou de ser arquivado por outra pessoa.
  // Só se confere um trecho fixo; a mensagem original nunca é repassada.
  if (e instanceof Error && e.message.includes("Só acesso ativo")) {
    return new AccessError("CONFLITO", "O acesso foi arquivado enquanto você salvava. Atualize a página.");
  }
  const code = typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" ? e.code : undefined;
  console.error("[acessos] falha inesperada", { name: e instanceof Error ? e.name : typeof e, code });
  return new AccessError("FALHA_GRAVACAO", "Não foi possível concluir a operação. Tente de novo.");
}

type Probe = Pick<PrismaClient, "access" | "user" | "accessEvent" | "$queryRaw">;

/**
 * Limite de tentativas negadas por pessoa: a tabela de auditoria é permanente (o banco não deixa
 * apagar), então quem repete tentativas não pode encher a tabela. Passando do limite na janela,
 * grava-se UM evento LIMITE_EXCEDIDO e as demais tentativas só recebem o erro, sem registro.
 */
export const DENIAL_WINDOW_MS = 60_000;
export const MAX_DENIALS_PER_WINDOW = 30;

const validId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= MAX_ID;

async function recordDenial(db: Probe, context: { actorId: number; accessId?: number }, reason: DenialReason): Promise<void> {
  // Só aponta para quem e para o acesso se eles existem (as chaves estrangeiras exigem).
  const actorId = validId(context.actorId) && (await db.user.findUnique({ where: { id: context.actorId }, select: { id: true } })) ? context.actorId : null;
  const accessId = validId(context.accessId) && (await db.access.findUnique({ where: { id: context.accessId }, select: { id: true } })) ? context.accessId : null;
  const recent = await recentEvents(db, { actorId, type: "ACESSO_NEGADO", windowMs: DENIAL_WINDOW_MS });
  if (recent >= MAX_DENIALS_PER_WINDOW) {
    const marked = await recentEvents(db, { actorId, type: "ACESSO_NEGADO", reason: "LIMITE_EXCEDIDO", windowMs: DENIAL_WINDOW_MS });
    if (marked === 0) await db.accessEvent.create({ data: { type: "ACESSO_NEGADO", reason: "LIMITE_EXCEDIDO", actorId, accessId: null } });
    return;
  }
  await db.accessEvent.create({ data: { type: "ACESSO_NEGADO", reason, actorId, accessId } });
}

/**
 * Executa a operação e garante a saída segura. Quando a falha é uma barreira de acesso (sem
 * permissão, acesso inexistente, usuário inválido, cofre fechado), registra a tentativa negada na
 * auditoria, FORA da transação da operação (que já foi desfeita). Se o registro falhar, o erro
 * original continua sendo o que sai.
 */
export async function guarded<T>(db: Probe, context: { actorId: number; accessId?: number }, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (e) {
    const error = toAccessError(e);
    const reason = DENIAL_BY_ERROR[error.code];
    if (reason) {
      try {
        await recordDenial(db, context, reason);
      } catch {
        console.error("[acessos] não foi possível registrar a tentativa negada");
      }
    }
    throw error;
  }
}
