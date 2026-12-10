// Categorias de acesso. Somente o administrador altera. Nada é apagado: tirar de uso é desativar
// (os acessos que já estão na categoria continuam nela). Categoria não guarda segredo nem tem
// auditoria própria (o histórico de quem alterou fica na data de atualização).
import type { AccessCategory, PrismaClient } from "@/generated/prisma/client";
import { AccessError, canManageAccessCategories } from "../domain/rules";
import { accessCategorySchema, type AccessCategoryInput } from "../domain/schemas";
import { toAccessError } from "./guard";
import { guardUnique, loadActor, parse, parseId, type Tx } from "./shared";

const DUP = "Já existe uma categoria com este nome.";

async function requireAdmin(tx: Tx, actorId: number) {
  const actor = await loadActor(tx, actorId);
  if (!canManageAccessCategories(actor)) throw new AccessError("SEM_PERMISSAO", "Somente administradores alteram as categorias de acesso.");
}

async function run<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (e) {
    throw toAccessError(e);
  }
}

export function createAccessCategory(db: PrismaClient, actorId: number, input: AccessCategoryInput): Promise<AccessCategory> {
  return run(async () => {
    const data = parse(accessCategorySchema, input);
    return db.$transaction(async (tx) => {
      await requireAdmin(tx, actorId);
      if (await tx.accessCategory.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } }, select: { id: true } })) throw new AccessError("DUPLICADO", DUP, "name");
      return guardUnique(tx.accessCategory.create({ data }), DUP, "name");
    });
  });
}

export function updateAccessCategory(db: PrismaClient, actorId: number, input: AccessCategoryInput & { id: number }): Promise<AccessCategory> {
  return run(async () => {
    const id = parseId(input?.id);
    const data = parse(accessCategorySchema, input);
    return db.$transaction(async (tx) => {
      await requireAdmin(tx, actorId);
      if (!(await tx.accessCategory.findUnique({ where: { id }, select: { id: true } }))) throw new AccessError("NAO_ENCONTRADO", "Categoria não encontrada.");
      const same = await tx.accessCategory.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } }, select: { id: true } });
      if (same) throw new AccessError("DUPLICADO", DUP, "name");
      return guardUnique(tx.accessCategory.update({ where: { id }, data }), DUP, "name");
    });
  });
}
