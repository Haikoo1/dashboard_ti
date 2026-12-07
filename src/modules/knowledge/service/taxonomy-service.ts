// Categorias, tipos de conteúdo e tags. Somente o administrador altera.
// Nada é apagado: tirar de uso é desativar (artigos antigos continuam com o que tinham).
import type { KbCategory, KbTag, KbType, PrismaClient } from "@/generated/prisma/client";
import { KnowledgeError, canManageTaxonomy } from "../domain/rules";
import { categorySchema, tagSchema, typeSchema, type CategoryInput, type TagInput, type TypeInput } from "../domain/schemas";
import { normalizeTagName } from "../domain/slug";
import { guardUnique, loadActor, parse, type Tx } from "./shared";

async function requireAdmin(tx: Tx, actorId: number) {
  const actor = await loadActor(tx, actorId);
  if (!canManageTaxonomy(actor)) throw new KnowledgeError("SEM_PERMISSAO", "Somente administradores alteram categorias, tipos e tags.");
}

const DUP = (what: string) => `Já existe ${what} com este nome.`;

export async function createCategory(db: PrismaClient, actorId: number, input: CategoryInput): Promise<KbCategory> {
  const data = parse(categorySchema, input);
  return db.$transaction(async (tx) => {
    await requireAdmin(tx, actorId);
    await assertNameFree(tx.kbCategory.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } } }), DUP("uma categoria"));
    return guardUnique(tx.kbCategory.create({ data }), DUP("uma categoria"), "name");
  });
}

export async function updateCategory(db: PrismaClient, actorId: number, input: CategoryInput & { id: number }): Promise<KbCategory> {
  const data = parse(categorySchema, input);
  return db.$transaction(async (tx) => {
    await requireAdmin(tx, actorId);
    if (!(await tx.kbCategory.findUnique({ where: { id: input.id } }))) throw new KnowledgeError("NAO_ENCONTRADO", "Categoria não encontrada.");
    await assertNameFree(tx.kbCategory.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id: input.id } } }), DUP("uma categoria"));
    return guardUnique(tx.kbCategory.update({ where: { id: input.id }, data }), DUP("uma categoria"), "name");
  });
}

export async function createType(db: PrismaClient, actorId: number, input: TypeInput): Promise<KbType> {
  const data = parse(typeSchema, input);
  return db.$transaction(async (tx) => {
    await requireAdmin(tx, actorId);
    await assertNameFree(tx.kbType.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } } }), DUP("um tipo"));
    return guardUnique(tx.kbType.create({ data }), DUP("um tipo"), "name");
  });
}

export async function updateType(db: PrismaClient, actorId: number, input: TypeInput & { id: number }): Promise<KbType> {
  const data = parse(typeSchema, input);
  return db.$transaction(async (tx) => {
    await requireAdmin(tx, actorId);
    if (!(await tx.kbType.findUnique({ where: { id: input.id } }))) throw new KnowledgeError("NAO_ENCONTRADO", "Tipo não encontrado.");
    await assertNameFree(tx.kbType.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id: input.id } } }), DUP("um tipo"));
    return guardUnique(tx.kbType.update({ where: { id: input.id }, data }), DUP("um tipo"), "name");
  });
}

/** Renomeia a tag (o nome normalizado acompanha) ou a ativa/desativa. */
export async function updateTag(db: PrismaClient, actorId: number, input: TagInput & { id: number }): Promise<KbTag> {
  const data = parse(tagSchema, input);
  const name = normalizeTagName(data.displayName);
  if (!name) throw new KnowledgeError("DADOS_INVALIDOS", "Use letras ou números no nome da tag.", "displayName");
  return db.$transaction(async (tx) => {
    await requireAdmin(tx, actorId);
    if (!(await tx.kbTag.findUnique({ where: { id: input.id } }))) throw new KnowledgeError("NAO_ENCONTRADO", "Tag não encontrada.");
    await assertNameFree(tx.kbTag.findFirst({ where: { name, NOT: { id: input.id } } }), "Já existe uma tag com este nome. Use a existente.", "displayName");
    return guardUnique(tx.kbTag.update({ where: { id: input.id }, data: { name, displayName: data.displayName, active: data.active } }), "Já existe uma tag com este nome.", "displayName");
  });
}

async function assertNameFree(found: Promise<unknown>, message: string, field = "name") {
  if (await found) throw new KnowledgeError("DUPLICADO", message, field);
}
