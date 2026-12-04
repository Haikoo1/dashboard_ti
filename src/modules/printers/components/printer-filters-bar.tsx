"use client";

// Pesquisa e filtros da listagem. Tudo fica no endereço; mudar volta à página 1.
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { hasActiveFilters, listFiltersToQuery, type PrinterListFilters } from "../domain/list-filters";
import { PRINTER_STATUS_LABEL } from "../domain/rules";
import { PRINTER_STATUSES } from "../domain/schemas";
import type { ListOptions } from "../queries/catalog";

const control = "h-9 rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

export function PrinterFiltersBar({ filters, options }: { filters: PrinterListFilters; options: ListOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");

  function apply(changes: Partial<PrinterListFilters>) {
    const next = { ...filters, ...changes, page: 1 };
    startTransition(() => router.push(`${pathname}${listFiltersToQuery(next)}`, { scroll: false }));
  }
  const applySearch = () => (search.trim() || undefined) !== filters.q && apply({ q: search.trim() || undefined });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    applySearch();
  };
  const number = (value: string) => (value === "" ? undefined : Number(value));
  const models = options.models.filter((m) => !filters.manufacturerId || m.manufacturerId === filters.manufacturerId);

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form onSubmit={onSubmit} role="search" className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onBlur={applySearch}
          placeholder="Pesquisar por identificação, patrimônio, série, modelo ou IP…"
          aria-label="Pesquisar impressoras"
          maxLength={100}
          className={cn(control, "w-full pl-9 text-sm")}
        />
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Select label="Setor" value={filters.sectorId} onChange={(v) => apply({ sectorId: number(v) })}>
          {options.sectors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        {/* Trocar de fabricante limpa o modelo, que pertence a um fabricante. */}
        <Select label="Fabricante" value={filters.manufacturerId} onChange={(v) => apply({ manufacturerId: number(v), modelId: undefined })}>
          {options.manufacturers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        <Select label="Modelo" value={filters.modelId} onChange={(v) => apply({ modelId: number(v) })}>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        <Select label="Status" value={filters.status} onChange={(v) => apply({ status: v === "" ? undefined : (v as PrinterListFilters["status"]) })}>
          {PRINTER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PRINTER_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        {hasActiveFilters(filters) && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              apply({ q: undefined, sectorId: undefined, manufacturerId: undefined, modelId: undefined, status: undefined });
            }}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border-strong text-xs text-muted hover:text-text"
          >
            <FilterX className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string | number | undefined; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={cn(control, "w-full min-w-0")}>
      <option value="">{label}: todos</option>
      {children}
    </select>
  );
}
