"use client";

// Barra da pesquisa de soluções: termos, categoria e período de conclusão (no endereço).
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { solutionFiltersToQuery, type SolutionFilters } from "../domain/solutions";

const field =
  "h-9 w-full rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

export function SolutionsSearchBar({ filters, categories }: { filters: SolutionFilters; categories: { id: number; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");

  function apply(changes: Partial<SolutionFilters>) {
    startTransition(() => router.push(`${pathname}${solutionFiltersToQuery({ ...filters, ...changes, page: 1 })}`, { scroll: false }));
  }
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    apply({ q: search.trim() || undefined });
  }
  const hasFilters = Boolean(filters.q || filters.categoryId || filters.closedFrom || filters.closedTo);

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form onSubmit={onSubmit} role="search" className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Descreva o problema: ex. impressora não imprime, VPN, senha bloqueada…"
            aria-label="Pesquisar soluções anteriores"
            maxLength={100}
            autoFocus={!filters.q}
            className={cn(field, "h-10 pl-9 text-sm")}
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-gold px-4 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright"
        >
          <Search className="size-4" aria-hidden />
          Pesquisar
        </button>
      </form>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">Categoria</span>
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
        </label>
        <DateInput label="Concluído de" value={filters.closedFrom} onChange={(v) => apply({ closedFrom: v || undefined })} />
        <DateInput label="Concluído até" value={filters.closedTo} onChange={(v) => apply({ closedTo: v || undefined })} />
      </div>
      {hasFilters && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setSearch("");
              startTransition(() => router.push(pathname, { scroll: false }));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text"
          >
            <FilterX className="size-3.5" aria-hidden />
            Limpar pesquisa
          </button>
        </div>
      )}
    </div>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      <input type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={cn(field, value && "border-gold-line text-gold-bright")} />
    </label>
  );
}
