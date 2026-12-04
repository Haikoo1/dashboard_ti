// Integridade das impressoras (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import { checkMaintenanceHistory, checkPrinterHistory } from "../domain/history-check";

export async function checkPrinterIntegrity(db: PrismaClient) {
  const [printers, events, maintenances] = await Promise.all([
    db.printer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, status: true, sectorId: true } }),
    db.printerEvent.findMany({
      orderBy: { id: "asc" },
      select: { printerId: true, maintenanceId: true, type: true, fromStatus: true, toStatus: true, changes: true },
    }),
    db.maintenance.findMany({ orderBy: { id: "asc" }, select: { id: true, printerId: true, status: true } }),
  ]);
  const byPrinter = Map.groupBy(events, (e) => e.printerId);
  const byMaintenance = Map.groupBy(events, (e) => e.maintenanceId);
  const maintenanceProblems = (printerId: number) =>
    maintenances
      .filter((m) => m.printerId === printerId)
      .flatMap((m) => {
        const own = byMaintenance.get(m.id) ?? [];
        const foreign = own.some((e) => e.printerId !== printerId) ? ["evento ligado a outra impressora"] : [];
        return [...checkMaintenanceHistory(m, own), ...foreign].map((p) => `manutenção ${m.id}: ${p}`);
      });
  const problems = printers
    .map((p) => ({ name: p.name, problems: [...checkPrinterHistory(p, byPrinter.get(p.id) ?? []), ...maintenanceProblems(p.id)] }))
    .filter((r) => r.problems.length > 0);
  return { printers: printers.length, events: events.length, maintenances: maintenances.length, problems };
}
