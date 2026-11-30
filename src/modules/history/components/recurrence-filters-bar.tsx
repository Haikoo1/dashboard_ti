"use client";

// Filtros da análise de recorrência: período, datas, categoria, setor e mínimo de ocorrências.
import { FilterX } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import {
  MIN_OCCURRENCES_DEFAULT,
  RECURRENCE_PERIOD_LABEL,
  RECURRENCE_PERIODS,
  recurrenceFiltersToQuery,
  type RecurrenceFilters,
} from "../domain/recurrence-filters";

const field =
  "h-9 w-full rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";
const MIN_OPTIONS = [2, 3, 5, 10, 20];

type Option = { id: number; name: string };

export function RecurrenceFiltersBar({
  filters,
  categories,
  sectors,
}: {
  filters: RecurrenceFilters;
  categories: Option[];
  sectors: Option[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const custom = Boolean(filters.from || filters.to);

  function apply(changes: Partial<RecurrenceFilters>) {
    startTransition(() => router.push(`${pathname}${recurrenceFiltersToQuery({ ...filters, ...changes })}`, { scroll: false }));
  }
  const changed = custom || filters.period !== "12m" || filters.categoryId || filters.sectorId || filters.min !== MIN_OCCURRENCES_DEFAULT;

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Período">
        <span className="mr-1 text-[10px] font-medium tracking-wide text-faint uppercase">Período</span>
        {RECURRENCE_PERIODS.map((p) => {
          const active = !custom && filters.period === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={active}
              onClick={() => apply({ period: p, from: undefined, to: undefined })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                active ? "border-gold bg-gold-soft text-gold-bright" : "border-border-strong text-muted hover:border-gold-line hover:text-text",
              )}
            >
              {RECURRENCE_PERIOD_LABEL[p]}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Labeled label="Aberto de">
          <input type="date" value={filters.from ?? ""} onChange={(e) => apply({ from: e.target.value || undefined })} className={cn(field, filters.from && "border-gold-line text-gold-bright")} />
        </Labeled>
        <Labeled label="Aberto até">
          <input type="date" value={filters.to ?? ""} onChange={(e) => apply({ to: e.target.value || undefined })} className={cn(field, filters.to && "border-gold-line text-gold-bright")} />
        </Labeled>
        <Labeled label="Categoria">
          <select
            value={filters.categoryId ?? ""}
            onChange={(e) => apply({ categoryId: e.target.value ? Number(e.target.value) : undefined })}
            className={cn(field, filters.categoryId !== undefined && "border-gold-line text-gold-bright")}
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="Setor">
          <select
            value={filters.sectorId ?? ""}
            onChange={(e) => apply({ sectorId: e.target.value ? Number(e.target.value) : undefined })}
            className={cn(field, filters.sectorId !== undefined && "border-gold-line text-gold-bright")}
          >
            <option value="">Todos</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label="Mínimo" className="col-span-2 md:col-span-1">
          <select value={filters.min} onChange={(e) => apply({ min: Number(e.target.value) })} className={field}>
            {MIN_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n} ou mais
              </option>
            ))}
          </select>
        </Labeled>
      </div>
      {changed && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => startTransition(() => router.push(pathname, { scroll: false }))}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text"
          >
            <FilterX className="size-3.5" aria-hidden />
            Restaurar padrão
          </button>
        </div>
      )}
    </div>
  );
}

function Labeled({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      {children}
    </label>
  );
}
