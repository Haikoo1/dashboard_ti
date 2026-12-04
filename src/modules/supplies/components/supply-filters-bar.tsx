"use client";

// Pesquisa e filtros da lista. Tudo fica no endereço; mudar volta à página 1.
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SUPPLY_TYPE_LABEL } from "../domain/labels";
import { supplyFiltersToQuery, type SupplyListFilters } from "../domain/list-filters";
import { SUPPLY_TYPES } from "../domain/schemas";
import { STOCK_SITUATION_LABEL } from "../domain/stock";
import { STOCK_SITUATION_FILTERS, stockFiltersToQuery, type StockListFilters } from "../domain/stock-filters";
import type { ManufacturerChoices } from "../queries/catalog";

const control = "h-9 rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

type Filters = SupplyListFilters | StockListFilters;
/** A lista de modelos filtra ativo/inativo; o estoque filtra pela situação. */
const toQuery = (f: Filters) => ("situation" in f ? stockFiltersToQuery(f) : supplyFiltersToQuery(f));
const STOCK_OPTIONS = { disponivel: "DISPONIVEL", baixo: "BAIXO", sem: "SEM_ESTOQUE", inativo: "INATIVO" } as const;

export function SupplyFiltersBar({ filters, manufacturers }: { filters: Filters; manufacturers: ManufacturerChoices }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q);
  const filtered = Boolean(filters.q || filters.type || filters.manufacturerId || ("situation" in filters ? filters.situation : filters.status !== "ativos"));

  function apply(changes: Partial<SupplyListFilters> | Partial<StockListFilters>) {
    const next = { ...filters, ...changes, page: 1 } as Filters;
    startTransition(() => router.push(`${pathname}${toQuery(next)}`, { scroll: false }));
  }
  const applySearch = () => search.trim() !== filters.q && apply({ q: search.trim() });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    applySearch();
  };

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form onSubmit={onSubmit} role="search" className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onBlur={applySearch}
          placeholder="Pesquisar por nome, código ou fabricante…"
          aria-label="Pesquisar suprimentos"
          maxLength={100}
          className={cn(control, "w-full pl-9 text-sm")}
        />
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Select label="Tipo" empty="Todos os tipos" value={filters.type ?? ""} onChange={(v) => apply({ type: SUPPLY_TYPES.find((t) => t === v) ?? null })}>
          {SUPPLY_TYPES.map((t) => (
            <option key={t} value={t}>
              {SUPPLY_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        <Select label="Fabricante" empty="Todos os fabricantes" value={filters.manufacturerId ?? ""} onChange={(v) => apply({ manufacturerId: v ? Number(v) : null })}>
          {manufacturers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
        {"situation" in filters ? (
          <Select label="Situação" empty="Todos os ativos" value={filters.situation ?? ""} onChange={(v) => apply({ situation: STOCK_SITUATION_FILTERS.find((s) => s === v) ?? null })}>
            {STOCK_SITUATION_FILTERS.map((s) => (
              <option key={s} value={s}>
                {STOCK_SITUATION_LABEL[STOCK_OPTIONS[s]]}
              </option>
            ))}
          </Select>
        ) : (
          <Select label="Situação" value={filters.status} onChange={(v) => apply({ status: v as SupplyListFilters["status"] })}>
            <option value="ativos">Ativos</option>
            <option value="inativos">Inativos</option>
            <option value="todos">Ativos e inativos</option>
          </Select>
        )}
        {filtered && (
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

function Select({ label, empty, value, onChange, children }: { label: string; empty?: string; value: string | number; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={control}>
      {empty && <option value="">{empty}</option>}
      {children}
    </select>
  );
}
