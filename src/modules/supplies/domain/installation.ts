// Instalação de suprimento em impressora: rótulos da retirada e a regra da data.
import type { RemovalDestination, RemovalReason } from "@/generated/prisma/enums";
import { addZonedDays, parseIsoDate, startOfZonedDay, zonedMidnight } from "@/lib/time-zone";

export const REMOVAL_REASONS = ["ESGOTADO", "DEFEITO", "DANIFICADO", "INCOMPATIVEL", "OUTRO"] as const satisfies readonly RemovalReason[];
export const REMOVAL_REASON_LABEL: Record<RemovalReason, string> = { ESGOTADO: "Esgotado", DEFEITO: "Defeito", DANIFICADO: "Danificado", INCOMPATIVEL: "Incompatível", OUTRO: "Outro" };

export const REMOVAL_DESTINATIONS = ["DESCARTADO", "DEVOLVIDO_ESTOQUE", "DEVOLVIDO_FORNECEDOR", "OUTRO"] as const satisfies readonly RemovalDestination[];
export const REMOVAL_DESTINATION_LABEL: Record<RemovalDestination, string> = {
  DESCARTADO: "Descartado",
  DEVOLVIDO_ESTOQUE: "Devolvido ao estoque",
  DEVOLVIDO_FORNECEDOR: "Devolvido ao fornecedor",
  OUTRO: "Outro",
};

/** Quantos dias para trás a data da instalação pode ser informada. */
export const INSTALL_BACKDATE_DAYS = 30;

/** Sem data, ou hoje: o instante do registro. Dia anterior: meio-dia daquele dia. Fora do limite: nulo. */
export function resolveInstalledAt(date: string | null | undefined, now: Date): Date | null {
  if (!date) return now;
  const parts = parseIsoDate(date);
  if (!parts) return null;
  const day = zonedMidnight(parts);
  const today = startOfZonedDay(now);
  if (day > today || day < addZonedDays(today, -INSTALL_BACKDATE_DAYS)) return null;
  return day.getTime() === today.getTime() ? now : new Date(day.getTime() + 12 * 60 * 60 * 1000);
}
