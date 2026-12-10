// Apoio comum aos services do cofre de acessos.
import { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import type { AccessEventType } from "@/generated/prisma/enums";
import { AccessError, canUseVault, canViewAccess, canWriteAccess, type Viewer } from "../domain/rules";

export type Tx = Prisma.TransactionClient;
export type Options = { now?: Date };

/**
 * Colunas de um acesso que saem do service. Lista explícita, de propósito: a senha cifrada mora
 * em outra tabela (acesso_segredos) e NUNCA entra num select de listagem ou de cadastro.
 */
export const ACCESS_SELECT = {
  id: true,
  name: true,
  url: true,
  username: true,
  description: true,
  notes: true,
  categoryId: true,
  visibility: true,
  status: true,
  createdById: true,
  updatedById: true,
  archivedById: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.AccessSelect;
export type AccessRecord = Prisma.AccessGetPayload<{ select: typeof ACCESS_SELECT }>;

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new AccessError("DADOS_INVALIDOS", issue.message, issue.path[0]?.toString());
}

/** Usuário que executa a operação. Só o necessário para decidir permissão. */
export async function loadActor(tx: Tx, actorId: number): Promise<NonNullable<Viewer>> {
  const actor = await tx.user.findUnique({ where: { id: actorId }, select: { id: true, role: true, active: true } });
  if (!actor?.active) throw new AccessError("USUARIO_INVALIDO", "Usuário não encontrado ou inativo.");
  return actor;
}

/** Id de acesso vindo de fora: inteiro positivo que cabe no banco (int4). Mensagem fixa. */
export function parseId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > MAX_ID) throw new AccessError("DADOS_INVALIDOS", "Acesso inválido.");
  return value;
}
export const MAX_ID = 2_147_483_647;

/**
 * Início de toda operação que ESCREVE num acesso existente. A ordem importa:
 * 1. usuário válido; 2. perfil que escreve (ANTES de qualquer trava: quem não pode escrever nem
 *    encosta na linha nem descobre se o id existe: a resposta é a mesma para qualquer id);
 * 3. trava da linha (FOR UPDATE); 4. quem não pode VER o acesso recebe o mesmo erro de um id que
 *    não existe (não revela que ele existe); 5. só então a permissão de escrita sobre este acesso.
 */
export async function lockWritable(tx: Tx, actorId: number, id: number): Promise<{ actor: NonNullable<Viewer>; current: AccessRecord }> {
  const actor = await loadActor(tx, actorId);
  if (!canWriteAccess(actor, null)) throw new AccessError("SEM_PERMISSAO", NOT_ALLOWED);
  if (!(await lockAccess(tx, id))) throw new AccessError("ACESSO_INEXISTENTE", NOT_FOUND);
  const current = await tx.access.findUniqueOrThrow({ where: { id }, select: ACCESS_SELECT });
  if (!canViewAccess(actor, current)) throw new AccessError("ACESSO_INEXISTENTE", NOT_FOUND);
  if (!canWriteAccess(actor, current)) throw new AccessError("SEM_PERMISSAO", NOT_ALLOWED);
  return { actor, current };
}
/**
 * Início de toda operação de LEITURA de um acesso (abrir, revelar, copiar). Mesma ordem de cuidado
 * da escrita: usuário, perfil que usa o cofre (antes de tocar em qualquer acesso) e, para quem não
 * pode ver o acesso, o MESMO erro de um id que não existe. Não trava a linha.
 */
export async function loadViewable(tx: Tx, actorId: number, id: number): Promise<{ actor: NonNullable<Viewer>; access: AccessRecord }> {
  const actor = await loadActor(tx, actorId);
  if (!canUseVault(actor)) throw new AccessError("SEM_PERMISSAO", NOT_ALLOWED);
  // FOR SHARE: segura a linha contra uma escrita simultânea (que usa FOR UPDATE) até o fim da
  // transação. Sem isso, a visibilidade poderia mudar entre a conferência e a leitura da senha.
  // Ordem de travas: acessos (aqui), depois o limite por pessoa, depois acesso_segredos.
  await tx.$queryRaw`SELECT id FROM acessos WHERE id = ${id} FOR SHARE`;
  const access = await tx.access.findUnique({ where: { id }, select: ACCESS_SELECT });
  if (!access || !canViewAccess(actor, access)) throw new AccessError("ACESSO_INEXISTENTE", NOT_FOUND);
  return { actor, access };
}

/**
 * Limite por pessoa, contado pelos eventos de auditoria. O bloqueio por pessoa (advisory lock da
 * transação) faz o limite valer mesmo com pedidos simultâneos: sem ele, 20 pedidos ao mesmo tempo
 * leriam "0 eventos" e passariam todos.
 */
const LIMIT_LOCK_NAMESPACE = 4210;
export async function enforceLimit(tx: Tx, actorId: number, type: AccessEventType, limit: { max: number; windowMs: number }): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LIMIT_LOCK_NAMESPACE}, ${actorId})`;
  const recent = await recentEvents(tx, { actorId, type, windowMs: limit.windowMs });
  if (recent >= limit.max) throw new AccessError("LIMITE_EXCEDIDO", "Muitos pedidos seguidos. Aguarde um minuto e tente de novo.");
}

/**
 * Quantos eventos da pessoa, do tipo (e, se pedido, do acesso ou do motivo) nos últimos `windowMs`.
 * A janela é medida no RELÓGIO DO BANCO (o mesmo que grava criado_em): contar com o relógio da
 * aplicação deixaria um servidor adiantado ou atrasado esticar ou encurtar o limite.
 * `actorId: null` conta os eventos sem usuário (tentativas de usuário inexistente).
 */
export async function recentEvents(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  filter: { actorId: number | null; type: AccessEventType; windowMs: number; accessId?: number; reason?: string },
): Promise<number> {
  const accessId = filter.accessId ?? null;
  const reason = filter.reason ?? null;
  const rows = await db.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM acesso_eventos
    WHERE usuario_id IS NOT DISTINCT FROM ${filter.actorId}::int
      AND tipo = ${filter.type}::tipo_evento_acesso
      AND (${accessId}::int IS NULL OR acesso_id = ${accessId}::int)
      AND (${reason}::text IS NULL OR motivo = ${reason}::text)
      AND criado_em >= clock_timestamp() - (${filter.windowMs}::int * interval '1 millisecond')`;
  return rows[0]?.n ?? 0;
}

const NOT_ALLOWED = "Você não tem permissão para esta operação.";
const NOT_FOUND = "Acesso não encontrado.";

/**
 * Trava a linha do acesso até o fim da transação. Toda operação que escreve no acesso e na senha
 * começa por aqui, para a ordem de travas ser sempre a mesma (acessos, depois acesso_segredos) e
 * não haver impasse entre duas operações simultâneas. Devolve falso se o acesso não existe.
 */
export async function lockAccess(tx: Tx, id: number): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM acessos WHERE id = ${id} FOR UPDATE`;
  return rows.length > 0;
}

/** Duas gravações simultâneas podem passar pela conferência prévia: o índice único decide. */
export async function guardUnique<T>(operation: Promise<T>, message: string, field?: string): Promise<T> {
  try {
    return await operation;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AccessError("DUPLICADO", message, field);
    throw e;
  }
}

/** Bloqueio otimista: quem salvou antes mudou a data de atualização. */
export function assertFresh(current: Date, expected: Date | undefined): void {
  if (expected === undefined) return;
  if (Number.isNaN(expected.getTime())) throw new AccessError("DADOS_INVALIDOS", "Atualize a página e tente de novo.");
  if (current.getTime() !== expected.getTime()) throw new AccessError("CONFLITO", "Este acesso foi alterado por outra pessoa. Atualize a página e tente de novo.");
}
