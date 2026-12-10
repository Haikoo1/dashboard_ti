// Quais tipos de aviso aparecem. Valem para o sistema inteiro (há um único login).
// Desligar só esconde: a sincronização continua registrando, então religar não perde nada.
import { NotificationKind, type PrismaClient } from "@/generated/prisma/client";

export async function mutedKinds(db: PrismaClient): Promise<NotificationKind[]> {
  const rows = await db.notificationMute.findMany({ select: { kind: true }, orderBy: { kind: "asc" } });
  return rows.map((r) => r.kind);
}

/** `false` quando o pedido (que vem do navegador) não é um tipo conhecido com ligado/desligado. */
export async function setKindEnabled(db: PrismaClient, kind: unknown, enabled: unknown): Promise<boolean> {
  if (!isKind(kind) || typeof enabled !== "boolean") return false;
  if (enabled) await db.notificationMute.deleteMany({ where: { kind } });
  else await db.notificationMute.createMany({ data: [{ kind }], skipDuplicates: true });
  return true;
}

function isKind(value: unknown): value is NotificationKind {
  return Object.values(NotificationKind).includes(value as NotificationKind);
}
