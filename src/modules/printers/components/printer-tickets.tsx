// Aba Chamados: PRs vinculados à impressora (os dados são os do próprio PR).
import { Plus, Ticket } from "lucide-react";
import Link from "next/link";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { StatusBadge } from "@/modules/tickets/components/ticket-badges";
import type { getPrinterTickets } from "../queries/tickets";

type Props = { printer: { id: number; status: PrinterStatus }; tickets: Awaited<ReturnType<typeof getPrinterTickets>> };

export function PrinterTickets({ printer, tickets }: Props) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Ticket className="size-4 text-gold" aria-hidden />
            Chamados
          </h4>
          <p className="mt-0.5 text-[11px] text-faint">{tickets.length === 0 ? "Nenhum PR vinculado." : `${tickets.length} PR(s) vinculado(s).`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tickets.length > 0 && (
            <Link href={`/prs?impressora=${printer.id}`} className="rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:border-gold-line hover:text-text">
              Ver na listagem
            </Link>
          )}
          {printer.status !== "INATIVA" && (
            <Link href={`/prs/novo?impressora=${printer.id}`} className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
              <Plus className="size-3.5" aria-hidden />
              Abrir PR
            </Link>
          )}
        </div>
      </header>
      <ul className="mt-4 divide-y divide-border">
        {tickets.map((t) => (
          <li key={t.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/prs/${t.number}`} className="font-mono text-xs font-semibold text-gold hover:underline">
                {t.number}
              </Link>
              <StatusBadge status={t.status} />
              <span className="text-xs font-medium break-words text-text">{t.title}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs break-words text-muted">{t.description}</p>
            <p className="mt-1 text-[11px] text-faint">
              Aberto em {formatDateTime(t.openedAt)} · Responsável: {t.assignee?.name ?? "sem responsável"}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
