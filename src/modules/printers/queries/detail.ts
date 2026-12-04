// Detalhe de uma impressora (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import { findNetworkDuplicates } from "./catalog";

/** Número do endereço (/impressoras/12) dentro do limite do banco, ou nulo. */
export function parsePrinterId(raw: string): number | null {
  const id = /^\d{1,10}$/.test(raw) ? Number(raw) : 0;
  return id > 0 && id <= 2_147_483_647 ? id : null;
}

export async function getPrinterDetail(db: PrismaClient, id: number) {
  const printer = await db.printer.findUnique({
    where: { id },
    include: {
      model: { include: { manufacturer: { select: { name: true } } } },
      sector: { select: { name: true, active: true } },
      responsible: { select: { name: true, active: true } },
      events: { where: { type: "CADASTRO" }, take: 1, select: { actor: { select: { name: true } } } },
    },
  });
  if (!printer) return null;
  const { events, ...data } = printer;
  return { ...data, registeredBy: events[0]?.actor.name ?? null, duplicates: await findNetworkDuplicates(db, printer) };
}
export type PrinterDetail = NonNullable<Awaited<ReturnType<typeof getPrinterDetail>>>;
