// Instalações na aba Suprimentos da impressora.
import { CircleCheck, Plus } from "lucide-react";
import Link from "next/link";
import type { InstallationRow } from "../queries/installations";
import type { getPrinterConsumption } from "../queries/overview";
import { InstallationTable } from "./installation-table";

type Props = {
  printer: { id: number; status: string };
  items: InstallationRow[];
  consumption: Awaited<ReturnType<typeof getPrinterConsumption>>;
  canVoid: boolean;
  saved: boolean;
};

export function PrinterInstallations({ printer, items, consumption, canVoid, saved }: Props) {
  return (
    <>
      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Instalação registrada.
        </p>
      )}
      {consumption.length > 0 && (
        <section className="rounded-xl border border-border bg-surface p-4 sm:px-5">
          <h4 className="text-sm font-semibold">Consumo nesta impressora</h4>
          <p className="mt-0.5 text-[11px] text-faint">Unidades nos últimos 12 meses e intervalo médio entre trocas.</p>
          <ul className="mt-3 divide-y divide-border text-xs">
            {consumption.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                <Link href={`/toners/modelos/${c.id}`} className="font-medium text-text hover:text-gold">
                  {c.name}
                </Link>
                <span className="text-muted">
                  <strong className="text-text">{c.quantity}</strong> {c.quantity === 1 ? "unidade" : "unidades"}
                  {c.intervalDays !== null && ` · troca a cada ${c.intervalDays} ${c.intervalDays === 1 ? "dia" : "dias"}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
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
