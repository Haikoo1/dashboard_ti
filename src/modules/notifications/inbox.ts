// O que a tela faz com as notificações já gravadas: contar, listar e marcar como lida.
// São do sistema inteiro (há um único login), não de cada usuário escolhido na barra.
import type { Notification, Prisma, PrismaClient } from "@/generated/prisma/client";
import { mutedKinds } from "./preferences";

export const NOTIFICATIONS_PAGE_SIZE = 20;

export type NotificationView = "abertas" | "historico";

export type NotificationPage = { items: Notification[]; total: number; page: number; pageCount: number };

/** Abertas dos tipos ligados nas preferências. */
async function visibleOpen(db: PrismaClient): Promise<Prisma.NotificationWhereInput> {
  return { resolvedAt: null, kind: { notIn: await mutedKinds(db) } };
}

export async function countUnread(db: PrismaClient): Promise<number> {
  return db.notification.count({ where: { ...(await visibleOpen(db)), readAt: null } });
}

export async function listNotifications(db: PrismaClient, { view, page }: { view: NotificationView; page: number }): Promise<NotificationPage> {
  // O histórico mostra tudo o que já aconteceu, mesmo de tipos desligados depois.
  const where: Prisma.NotificationWhereInput = view === "historico" ? { resolvedAt: { not: null } } : await visibleOpen(db);
  const orderBy: Prisma.NotificationOrderByWithRelationInput[] =
    view === "historico"
      ? [{ resolvedAt: "desc" }, { id: "desc" }]
      : // Não lidas (sem data de leitura) primeiro.
        [{ readAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }, { id: "desc" }];

  const total = await db.notification.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));
  const current = Number.isInteger(page) ? Math.min(Math.max(page, 1), pageCount) : 1;
  const items = await db.notification.findMany({ where, orderBy, skip: (current - 1) * NOTIFICATIONS_PAGE_SIZE, take: NOTIFICATIONS_PAGE_SIZE });
  return { items, total, page: current, pageCount };
}

export async function markRead(db: PrismaClient, id: number, now = new Date()): Promise<void> {
  // O número vem do navegador: só um inteiro que caiba na coluna chega ao banco.
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) return;
  await db.notification.updateMany({ where: { id, readAt: null }, data: { readAt: now } });
}

export async function markAllRead(db: PrismaClient, now = new Date()): Promise<void> {
  await db.notification.updateMany({ where: { ...(await visibleOpen(db)), readAt: null }, data: { readAt: now } });
}
