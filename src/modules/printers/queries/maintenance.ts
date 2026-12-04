// Manutenções de uma impressora: abertas primeiro, depois as mais recentes.
import type { PrismaClient } from "@/generated/prisma/client";
import { isOpenMaintenance } from "../domain/maintenance";

export async function listMaintenances(db: PrismaClient, printerId: number) {
  const rows = await db.maintenance.findMany({
    where: { printerId },
    orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    include: {
      technician: { select: { id: true, name: true } },
      events: { where: { type: "MANUTENCAO_CANCELADA" }, select: { reason: true } },
    },
  });
  return rows.sort((a, b) => Number(isOpenMaintenance(b.status)) - Number(isOpenMaintenance(a.status)));
}
export type MaintenanceRow = Awaited<ReturnType<typeof listMaintenances>>[number];

/** Opções de técnico: equipe de TI ativa. */
export function getTechnicians(db: PrismaClient) {
  return db.user.findMany({ where: { active: true, role: { in: ["ADMIN", "TECNICO"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}
