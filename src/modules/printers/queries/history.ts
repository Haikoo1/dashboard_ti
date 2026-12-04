// Histórico de uma impressora (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import { FILTER_TYPES, describePrinterEvent, type HistoryFilter } from "../domain/timeline";

export async function getPrinterHistory(db: PrismaClient, printerId: number, filter: HistoryFilter) {
  const events = await db.printerEvent.findMany({
    where: { printerId, ...(filter !== "tudo" && { type: { in: FILTER_TYPES[filter] } }) },
    // A ordem de gravação (id) é a ordem em que os valores mudaram.
    orderBy: { id: "desc" },
    include: { actor: { select: { name: true } } },
  });
  return events.map(({ actor, ...event }) => describePrinterEvent({ ...event, actorName: actor.name }));
}
