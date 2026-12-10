// Consultas do cofre (somente leitura): lista, detalhe e categorias.
//
// REGRAS DESTE ARQUIVO (a regra de lint confere a primeira):
// - Nunca lê a coluna da senha cifrada (`encrypted`): só quem decifra, no service, lê. Aqui só se
//   pergunta se EXISTE senha e quando foi trocada, com select explícito.
// - A lista nunca traz observações (texto aberto), e a busca também não olha nelas.
// - Quem não pode ver um acesso recebe o mesmo erro de um id que não existe.
import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { AccessError, LIST_PAGE_SIZE, canUseVault, type Viewer } from "../domain/rules";
import { listFiltersSchema, type ListFiltersInput } from "../domain/schemas";
import { guarded } from "../service/guard";
import { loadActor, parse } from "../service/shared";

/** Se há senha guardada e quando/quem a trocou. Nunca o valor, nem cifrado. */
const SECRET_INFO = { select: { updatedAt: true, updatedBy: { select: { id: true, name: true } } } } as const;

const LIST_SELECT = {
  id: true,
  name: true,
  url: true,
  username: true,
  description: true,
  categoryId: true,
  visibility: true,
  status: true,
  updatedAt: true,
  archivedAt: true,
  category: { select: { id: true, name: true, active: true } },
  secret: SECRET_INFO,
} as const satisfies Prisma.AccessSelect;

export type AccessListItem = Omit<Prisma.AccessGetPayload<{ select: typeof LIST_SELECT }>, "secret"> & { hasSecret: boolean; secretUpdatedAt: Date | null };
export type AccessPage = { items: AccessListItem[]; total: number; page: number; pageSize: number };

/** O que o perfil enxerga: administrador tudo, técnico só "Equipe de TI". */
function visibleTo(viewer: NonNullable<Viewer>): Prisma.AccessWhereInput {
  return viewer.role === "ADMIN" ? {} : { visibility: "EQUIPE_TI" };
}

/** Lista de acessos, só leitura. Não grava evento de consulta (D5 vale para a abertura do detalhe). */
export function listAccesses(db: PrismaClient, viewerId: number, input: ListFiltersInput = {}): Promise<AccessPage> {
  return guarded(db, { actorId: viewerId }, async () => {
    const filters = parse(listFiltersSchema, input);
    const viewer = await loadActor(db, viewerId);
    if (!canUseVault(viewer)) throw new AccessError("SEM_PERMISSAO", "Você não tem permissão para esta operação.");
    // Cada palavra precisa aparecer em algum destes campos (observações ficam de fora, de propósito).
    // Sem diferença de maiúsculas, mas COM diferença de acentos.
    const terms = [...new Set((filters.q ?? "").split(/\s+/).filter((t) => t.length > 0))].slice(0, 8);
    const words = terms.map((term): Prisma.AccessWhereInput => ({
      OR: (["name", "url", "username", "description"] as const).map((field) => ({ [field]: { contains: term, mode: "insensitive" } })),
    }));
    const where: Prisma.AccessWhereInput = {
      AND: [visibleTo(viewer), { status: filters.status }, ...(filters.categoryId ? [{ categoryId: filters.categoryId }] : []), ...words],
    };
    // Em sequência (não em paralelo): o driver avisa quando duas consultas disputam a mesma conexão.
    const rows = await db.access.findMany({ where, select: LIST_SELECT, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (filters.page - 1) * LIST_PAGE_SIZE, take: LIST_PAGE_SIZE });
    const total = await db.access.count({ where });
    return { items: rows.map(({ secret, ...rest }) => ({ ...rest, hasSecret: secret !== null, secretUpdatedAt: secret?.updatedAt ?? null })), total, page: filters.page, pageSize: LIST_PAGE_SIZE };
  });
}

/** Categorias para filtro e formulário (equipe de TI). `activeOnly` para o formulário de cadastro. */
export async function listAccessCategories(db: PrismaClient, viewerId: number, activeOnly = false) {
  return guarded(db, { actorId: viewerId }, async () => {
    const viewer = await loadActor(db, viewerId);
    if (!canUseVault(viewer)) throw new AccessError("SEM_PERMISSAO", "Você não tem permissão para esta operação.");
    return db.accessCategory.findMany({
      where: activeOnly ? { active: true } : {},
      // A contagem respeita o que o perfil pode VER (e só ativos): senão o técnico descobriria quantos
      // acessos "Somente administradores" existem em cada categoria.
      select: { id: true, name: true, description: true, sortOrder: true, active: true, _count: { select: { accesses: { where: { AND: [visibleTo(viewer), { status: "ATIVO" }] } } } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
  });
}
