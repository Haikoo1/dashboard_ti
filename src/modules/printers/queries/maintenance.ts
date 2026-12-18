// Manutenções de uma impressora: abertas primeiro, depois as mais recentes.
import type { PrismaClient } from "@/generated/prisma/client";
import { isOpenMaintenance } from "../domain/maintenance";

export async function listMaintenances(db: PrismaClient, printerId: number) {
  const rows = await db.maintenance.findMany({
    where: { printerId },
    orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    include: {
      events: { where: { type: "MANUTENCAO_CANCELADA" }, select: { reason: true } },
    },
  });
  return rows.sort((a, b) => Number(isOpenMaintenance(b.status)) - Number(isOpenMaintenance(a.status)));
}
export type MaintenanceRow = Awaited<ReturnType<typeof listMaintenances>>[number];
