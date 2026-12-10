"use server";

// Server Actions das notificações. Cada uma confere a sessão antes de tocar no banco.
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { requireLogin } from "@/modules/auth/require-login";
import { countUnread, markAllRead, markRead } from "./inbox";
import { setKindEnabled } from "./preferences";
import { syncNotifications } from "./service";

export type NotificationResult = { ok: boolean; message: string };

const READ_FAILED = "Não foi possível marcar como lida. Tente novamente.";
const SAVE_FAILED = "Não foi possível salvar a preferência. Tente novamente.";

export async function markNotificationReadAction(id: number): Promise<NotificationResult> {
  await requireLogin();
  return change(READ_FAILED, () => markRead(db, id));
}

export async function markAllNotificationsReadAction(): Promise<NotificationResult> {
  await requireLogin();
  return change(READ_FAILED, () => markAllRead(db));
}

export async function setNotificationKindAction(kind: string, enabled: boolean): Promise<NotificationResult> {
  await requireLogin();
  return change(SAVE_FAILED, async () => {
    if (!(await setKindEnabled(db, kind, enabled))) throw new Error("Pedido de preferência inválido.");
  });
}

/** Consulta periódica do sino com o sistema aberto. `null` = não deu para saber agora. */
export async function unreadCountAction(): Promise<number | null> {
  await requireLogin();
  try {
    await syncNotifications(db);
    return await countUnread(db);
  } catch (e) {
    console.error(e);
    return null;
  }
}

async function change(failure: string, operation: () => Promise<void>): Promise<NotificationResult> {
  try {
    await operation();
  } catch (e) {
    console.error(e);
    return { ok: false, message: failure };
  }
  refresh();
  return { ok: true, message: "" };
}
