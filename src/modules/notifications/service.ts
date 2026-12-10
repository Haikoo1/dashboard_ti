// Deixa a tabela de notificações igual à situação atual: cria o que surgiu, atualiza o texto do que
// mudou e encerra (sem apagar) o que não tem mais motivo. Pode ser chamada quantas vezes quiser.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { STALLED_MAINTENANCE_DAYS, buildNotifications, type Facts } from "./domain";

const DAY = 86_400_000;
/** Número da trava do PostgreSQL que deixa uma sincronização por vez. */
const SYNC_LOCK = 1301;

type Tx = Prisma.TransactionClient;

// Em sequência: dentro da transação as consultas usam a mesma conexão.
async function loadFacts(db: Tx, now: Date): Promise<Facts> {
  const tickets = await db.ticket.findMany({
    where: { status: { in: ["ABERTO", "EM_ANDAMENTO", "PENDENTE"] }, dueAt: { lt: now } },
    select: { id: true, number: true, title: true, dueAt: true },
  });
  const supplies = await db.tonerModel.findMany({
    where: { active: true },
    select: { id: true, code: true, manufacturer: { select: { name: true } }, stock: { select: { quantity: true, minimum: true } } },
  });
  const maintenances = await db.maintenance.findMany({
    where: { status: { in: ["ABERTA", "EM_ANDAMENTO"] }, openedAt: { lt: new Date(now.getTime() - STALLED_MAINTENANCE_DAYS * DAY) } },
    select: { id: true, printerId: true, openedAt: true, printer: { select: { name: true } } },
  });
  return {
    overdueTickets: tickets,
    supplies: supplies.map((s) => ({
      id: s.id,
      label: `${s.manufacturer.name} ${s.code}`,
      quantity: s.stock?.quantity ?? 0,
      minimum: s.stock?.minimum ?? 0,
    })),
    stalledMaintenances: maintenances.map((m) => ({ id: m.id, printerId: m.printerId, printerName: m.printer.name, openedAt: m.openedAt })),
  };
}

export async function syncNotifications(db: PrismaClient, now = new Date()): Promise<void> {
  // Tudo ou nada, e uma de cada vez: uma tela com leitura mais antiga não encerra o que outra acabou de criar.
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SYNC_LOCK}::bigint)`;
      await mirror(tx, now);
    },
    // Banco na internet pode demorar para acordar: mais folga que o padrão (2 s e 5 s).
    { maxWait: 5_000, timeout: 10_000 },
  );
}

async function mirror(db: Tx, now: Date): Promise<void> {
  const current = buildNotifications(await loadFacts(db, now));
  const byKey = new Map(current.map((n) => [n.key, n]));
  const open = await db.notification.findMany({ where: { resolvedAt: null }, select: { id: true, key: true, title: true, detail: true } });
  const openKeys = new Set(open.map((n) => n.key));

  const resolved = open.filter((n) => !byKey.has(n.key)).map((n) => n.id);
  if (resolved.length > 0) await db.notification.updateMany({ where: { id: { in: resolved }, resolvedAt: null }, data: { resolvedAt: now } });

  for (const saved of open) {
    const next = byKey.get(saved.key);
    if (next && (next.title !== saved.title || next.detail !== saved.detail)) {
      await db.notification.update({ where: { id: saved.id }, data: { title: next.title, detail: next.detail } });
    }
  }

  // skipDuplicates: a trava já evita a disputa; o índice único é a segunda garantia contra duplicar.
  const fresh = current.filter((n) => !openKeys.has(n.key));
  if (fresh.length > 0) await db.notification.createMany({ data: fresh.map((n) => ({ ...n, createdAt: now })), skipDuplicates: true });
}
