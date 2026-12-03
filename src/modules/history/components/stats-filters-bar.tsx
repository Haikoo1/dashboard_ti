"use client";

// Período de análise e comparação de períodos (tudo no endereço da página).
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import {
  COMPARISON_LABEL,
  COMPARISONS,
  STATS_PERIOD_LABEL,
  STATS_PERIODS,
  statsFiltersToQuery,
  type ComparisonKey,
  type StatsFilters,
  type StatsPeriod,
} from "../domain/stats-period";

const field =
  "h-9 w-full rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

function useApply(filters: StatsFilters) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const apply = (changes: Partial<StatsFilters>) =>
    startTransition(() => router.push(`${pathname}${statsFiltersToQuery({ ...filters, ...changes })}`, { scroll: false }));
  return { apply, isPending };
}

/** Período de análise dos indicadores e gráficos. */
export function StatsPeriodBar({ filters }: { filters: StatsFilters }) {
  const { apply, isPending } = useApply(filters);
  const [from, setFrom] = useState(filters.from ?? "");
  const [to, setTo] = useState(filters.to ?? "");
  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Período de análise">
        <span className="mr-1 text-[10px] font-medium tracking-wide text-faint uppercase">Período</span>
        {STATS_PERIODS.map((p: StatsPeriod) => (
          <Chip
            key={p}
            active={filters.period === p}
            onClick={() => (p === "personalizado" ? apply({ period: p, from: from || undefined, to: to || undefined }) : apply({ period: p, from: undefined, to: undefined }))}
          >
            {STATS_PERIOD_LABEL[p]}
          </Chip>
        ))}
      </div>
      {filters.period === "personalizado" && (
        <form
          className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            apply({ from: from || undefined, to: to || undefined });
          }}
        >
          <Labeled label="De">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} required />
          </Labeled>
          <Labeled label="Até">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} required />
          </Labeled>
          <button type="submit" className="col-span-2 h-9 self-end rounded-lg bg-gold px-4 text-xs font-semibold text-bg hover:bg-gold-bright sm:col-span-1">
            Aplicar
          </button>
        </form>
      )}
    </div>
  );
}

/** Escolha da comparação de períodos. */
export function ComparisonBar({ filters }: { filters: StatsFilters }) {
  const { apply, isPending } = useApply(filters);
  const [dates, setDates] = useState({ aFrom: filters.aFrom ?? "", aTo: filters.aTo ?? "", bFrom: filters.bFrom ?? "", bTo: filters.bTo ?? "" });
  const set = (key: keyof typeof dates) => (e: React.ChangeEvent<HTMLInputElement>) => setDates((d) => ({ ...d, [key]: e.target.value }));
  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Comparação">
        {COMPARISONS.map((c: ComparisonKey) => (
          <Chip key={c} active={filters.compare === c} onClick={() => apply({ compare: c })}>
            {COMPARISON_LABEL[c]}
          </Chip>
        ))}
      </div>
      {filters.compare === "personalizado" && (
        <form
          className="grid grid-cols-2 gap-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            apply({ aFrom: dates.aFrom || undefined, aTo: dates.aTo || undefined, bFrom: dates.bFrom || undefined, bTo: dates.bTo || undefined });
          }}
        >
          <Labeled label="Período A: de">
            <input type="date" value={dates.aFrom} onChange={set("aFrom")} className={field} required />
          </Labeled>
          <Labeled label="Período A: até">
            <input type="date" value={dates.aTo} onChange={set("aTo")} className={field} required />
          </Labeled>
          <Labeled label="Período B: de">
            <input type="date" value={dates.bFrom} onChange={set("bFrom")} className={field} required />
          </Labeled>
          <Labeled label="Período B: até">
            <input type="date" value={dates.bTo} onChange={set("bTo")} className={field} required />
          </Labeled>
          <button type="submit" className="col-span-2 h-9 self-end rounded-lg bg-gold px-4 text-xs font-semibold text-bg hover:bg-gold-bright lg:col-span-1">
            Comparar
          </button>
        </form>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active ? "border-gold bg-gold-soft text-gold-bright" : "border-border-strong text-muted hover:border-gold-line hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      {children}
    </label>
  );
}
