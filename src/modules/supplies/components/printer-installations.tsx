// Instalações na aba Suprimentos da impressora.
import { CircleCheck, Plus } from "lucide-react";
import Link from "next/link";
import type { InstallationRow } from "../queries/installations";
import { InstallationTable } from "./installation-table";

type Props = { printer: { id: number; status: string }; items: InstallationRow[]; canVoid: boolean; saved: boolean };

export function PrinterInstallations({ printer, items, canVoid, saved }: Props) {
  return (
    <>
      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Instalação registrada.
        </p>
      )}
      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
          <h4 className="text-sm font-semibold">Instalações e trocas</h4>
          {printer.status !== "INATIVA" && (
            <Link href={`/toners/instalacoes/nova?impressora=${printer.id}`} className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
              <Plus className="size-4" aria-hidden />
              Registrar instalação
            </Link>
          )}
        </header>
        {items.length === 0 ? (
          <p className="px-6 pb-6 text-center text-xs text-faint">Nenhuma instalação registrada nesta impressora.</p>
        ) : (
          <InstallationTable items={items} canVoid={canVoid} showPrinter={false} />
        )}
      </section>
    </>
  );
}
