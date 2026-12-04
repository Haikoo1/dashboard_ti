// Aba Histórico da impressora: eventos com valores anteriores e posteriores.
import { ArrowRight, History, MapPin, Network, Pencil, Power, Printer, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { HISTORY_FILTERS, HISTORY_FILTER_LABEL, type HistoryFilter, type HistoryKind, type PrinterTimelineItem } from "../domain/timeline";

const ICON: Record<HistoryKind, LucideIcon> = { cadastro: Printer, dados: Pencil, movimentacao: MapPin, rede: Network, status: Power, manutencao: Wrench };

export function PrinterHistory({ printerId, filter, items }: { printerId: number; filter: HistoryFilter; items: PrinterTimelineItem[] }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold">
          <History className="size-4 text-gold" aria-hidden />
          Histórico do equipamento
        </h4>
        <nav aria-label="Filtrar histórico" className="flex flex-wrap gap-1.5">
          {HISTORY_FILTERS.map((f) => (
            <Link
              key={f}
              href={`/impressoras/${printerId}?aba=historico${f === "tudo" ? "" : `&tipo=${f}`}`}
              scroll={false}
              aria-current={f === filter ? "true" : undefined}
              className={cn("rounded-md border px-2.5 py-1 text-[11px] font-medium", f === filter ? "border-gold-line bg-gold-soft text-gold" : "border-border text-muted hover:text-text")}
            >
              {HISTORY_FILTER_LABEL[f]}
            </Link>
          ))}
        </nav>
      </header>
      <p className="mt-1 text-[11px] text-faint">Registros não podem ser alterados nem excluídos. Correções entram como um novo registro.</p>

      {items.length === 0 ? (
        <p className="py-10 text-center text-xs text-faint">Nenhum registro deste tipo.</p>
      ) : (
        <ol className="mt-4 space-y-4">
          {items.map((item) => {
            const Icon = ICON[item.kind];
            return (
              <li key={item.id} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border-strong bg-surface-2 text-gold">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 border-b border-border/60 pb-4">
                  <p className="text-xs text-muted">
                    <span className="font-medium text-text">{item.actorName}</span> {item.action}
                  </p>
                  <p className="text-[11px] text-faint">{formatDateTime(item.createdAt)}</p>
                  <ul className="mt-2 space-y-1">
                    {item.changes.map((c) => (
                      <li key={c.label} className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-faint">{c.label}:</span>
                        {item.kind !== "cadastro" && (
                          <>
                            <span className="break-all whitespace-pre-line text-muted line-through decoration-border-strong">{c.from ?? "vazio"}</span>
                            <ArrowRight className="size-3 text-faint" aria-label="para" />
                          </>
                        )}
                        <span className="break-all whitespace-pre-line text-text">{c.to ?? "vazio"}</span>
                      </li>
                    ))}
                  </ul>
                  {item.reason && (
                    <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs whitespace-pre-line text-muted">
                      <span className="text-faint">Motivo: </span>
                      {item.reason}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
