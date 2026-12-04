// "Suprimentos utilizados" na página do PR e no histórico: consulta, sem gravar nada no PR.
// Visível só para a equipe de TI.
import { Droplet, Plus } from "lucide-react";
import Link from "next/link";
import type { UserRole } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { ACTIVE_STATUSES } from "@/modules/tickets/status";
import { canRegisterSupplies, canViewSupplies } from "../domain/rules";
import { getTicketSupplies } from "../queries/installations";
import { InstallationTable } from "./installation-table";

export async function TicketSupplies({ number, viewer }: { number: string; viewer: { role: UserRole } | null }) {
  if (!viewer || !canViewSupplies(viewer.role)) return null;
  const ticket = await getTicketSupplies(db, number);
  if (!ticket) return null;
  const open = (ACTIVE_STATUSES as readonly string[]).includes(ticket.status);
  const items = ticket.supplyInstallations;
  // Sem impressora e sem uso registrado, o assunto não é deste PR.
  if (items.length === 0 && !(open && ticket.printer)) return null;
  const printer = ticket.printer && ticket.printer.status !== "INATIVA" ? `&impressora=${ticket.printer.id}` : "";
  const canInstall = open && ticket.printer?.status !== "INATIVA";

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Droplet className="size-4 text-gold" aria-hidden />
          Suprimentos utilizados
        </h3>
        {canInstall && (
          <Link href={`/toners/instalacoes/nova?pr=${ticket.number}${printer}`} className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-text hover:border-gold-line">
            <Plus className="size-3.5" aria-hidden />
            Registrar instalação ou troca
          </Link>
        )}
      </header>
      {items.length === 0 ? (
        <p className="px-6 pb-6 text-center text-xs text-faint">Nenhum suprimento vinculado a este PR.</p>
      ) : (
        <InstallationTable items={items} canVoid={canRegisterSupplies(viewer.role)} />
      )}
    </section>
  );
}
