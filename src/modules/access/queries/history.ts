// Histórico de auditoria do cofre (somente leitura, somente administrador).
// Os eventos nunca guardam valor de campo, senha nem cifrado (o banco confere); aqui também não
// se lê nada além disso. Paginação por cursor (id do último evento): o histórico só cresce.
import type { PrismaClient } from "@/generated/prisma/client";
import type { AccessEventType } from "@/generated/prisma/enums";
import { AccessError, HISTORY_PAGE_SIZE, canViewHistory } from "../domain/rules";
import { historyFiltersSchema, type HistoryFiltersInput } from "../domain/schemas";
import { guarded } from "../service/guard";
import { loadActor, parse } from "../service/shared";

export type AccessHistoryItem = {
  id: number;
  type: AccessEventType;
  /** Nomes dos campos alterados (só na criação e na edição). */
  changes: string[] | null;
  /** Só tentativa negada: código fechado (SEM_PERMISSAO, COFRE_FECHADO...). */
  reason: string | null;
  createdAt: Date;
  actor: { id: number; name: string } | null;
  access: { id: number; name: string } | null;
};
export type AccessHistoryPage = { items: AccessHistoryItem[]; nextCursor: number | null };

const asNames = (value: unknown): string[] | null => (Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : null);

export function listAccessHistory(db: PrismaClient, viewerId: number, input: HistoryFiltersInput = {}): Promise<AccessHistoryPage> {
  return guarded(db, { actorId: viewerId }, async () => {
    const filters = parse(historyFiltersSchema, input);
    const viewer = await loadActor(db, viewerId);
    if (!canViewHistory(viewer)) throw new AccessError("SEM_PERMISSAO", "Somente administradores veem o histórico do cofre.");
    const rows = await db.accessEvent.findMany({
      where: { ...(filters.accessId ? { accessId: filters.accessId } : {}), ...(filters.type ? { type: filters.type } : {}), ...(filters.cursor ? { id: { lt: filters.cursor } } : {}) },
      select: {
        id: true,
        type: true,
        changes: true,
        reason: true,
        createdAt: true,
        actor: { select: { id: true, name: true } },
        access: { select: { id: true, name: true } },
      },
      orderBy: { id: "desc" },
      take: HISTORY_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, HISTORY_PAGE_SIZE);
    return {
      items: page.map((e) => ({ ...e, changes: asNames(e.changes) })),
      nextCursor: rows.length > HISTORY_PAGE_SIZE ? page[page.length - 1].id : null,
    };
  });
}
