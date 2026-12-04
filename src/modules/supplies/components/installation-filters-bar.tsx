"use client";

// Pesquisa e filtros das instalações. Tudo fica no endereço; mudar volta à página 1.
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { INSTALLATION_STATUS_FILTERS, installationFiltersToQuery, type InstallationFilters } from "../domain/installation-filters";

const control = "h-9 min-w-0 rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";
const STATUS_LABEL = { instaladas: "Instaladas", retiradas: "Retiradas", anuladas: "Anuladas" } as const;

export function InstallationFiltersBar({ filters, printers }: { filters: InstallationFilters; printers: { id: number; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q);

  function apply(changes: Partial<InstallationFilters>) {
    startTransition(() => router.push(`${pathname}${installationFiltersToQuery({ ...filters, ...changes, page: 1 })}`, { scroll: false }));
  }
  const applySearch = () => search.trim() !== filters.q && apply({ q: search.trim() });

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applySearch();
        }}
        role="search"
        className="relative"
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={applySearch} placeholder="Pesquisar por impressora, suprimento ou observação…" aria-label="Pesquisar instalações" maxLength={100} className={cn(control, "w-full pl-9 text-sm")} />
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <select aria-label="Impressora" value={filters.printerId ?? ""} onChange={(e) => apply({ printerId: e.target.value ? Number(e.target.value) : null })} className={control}>
          <option value="">Todas as impressoras</option>
          {printers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="Situação" value={filters.status ?? ""} onChange={(e) => apply({ status: INSTALLATION_STATUS_FILTERS.find((s) => s === e.target.value) ?? null })} className={control}>
          <option value="">Todas as situações</option>
          {INSTALLATION_STATUS_FILTERS.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {(filters.q || filters.printerId || filters.status) && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              startTransition(() => router.push(pathname, { scroll: false }));
            }}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-medium text-muted hover:text-text"
          >
            <FilterX className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}
