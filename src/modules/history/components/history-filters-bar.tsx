"use client";

// Pesquisa avançada, filtros rápidos, filtros e ordenação da consulta histórica.
// Tudo fica no endereço da página; cada alteração volta para a página 1.
import { ArrowDownWideNarrow, ArrowUpNarrowWide, FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { FilterOptions } from "@/modules/tickets/queries/list";
import { STATUS_LABEL } from "@/modules/tickets/status";
import {
  CLOSED_GROUP,
  HISTORY_DEFAULT_DIRECTION,
  HISTORY_SORT_LABEL,
  HISTORY_SORTS,
  QUICK_FILTERS,
  SEARCH_FIELD_LABEL,
  SEARCH_FIELDS,
  historyFiltersToQuery,
  isQuickFilterActive,
  type HistoryFilters,
  type HistorySort,
  type SearchField,
} from "../domain/filters";

const STATUSES = Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[];
// Sem largura: cada campo define a sua (o cn não resolve classes conflitantes).
const base = "h-9 rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";
const control = `${base} w-full`;

export function HistoryFiltersBar({
  filters,
  options,
  hasFilters,
}: {
  filters: HistoryFilters;
  options: FilterOptions;
  hasFilters: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");
  const [field, setField] = useState<SearchField>(filters.field);

  function apply(changes: Partial<HistoryFilters>) {
    const next: Partial<HistoryFilters> = { ...filters, ...changes, page: 1 };
    startTransition(() => router.push(`${pathname}${historyFiltersToQuery(next)}`, { scroll: false }));
  }

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    apply({ q: search.trim() || undefined, field });
  }

  const set = <K extends keyof HistoryFilters>(key: K) => (value: string) =>
    apply({ [key]: value === "" ? undefined : (value as HistoryFilters[K]) } as Partial<HistoryFilters>);
  const setNumber = <K extends keyof HistoryFilters>(key: K) => (value: string) =>
    apply({ [key]: value === "" ? undefined : Number(value) } as Partial<HistoryFilters>);

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      {/* Filtros rápidos */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtros rápidos">
        <span className="mr-1 text-[10px] font-medium tracking-wide text-faint uppercase">Filtros rápidos</span>
        {QUICK_FILTERS.map((q) => {
          const active = isQuickFilterActive(filters, q.apply);
          // Desligar um filtro rápido limpa só o que ele ligou.
          const off = Object.fromEntries(Object.keys(q.apply).map((k) => [k, undefined])) as Partial<HistoryFilters>;
          return (
            <button
              key={q.key}
              type="button"
              aria-pressed={active}
              onClick={() => apply(active ? off : q.apply)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                active ? "border-gold bg-gold-soft text-gold-bright" : "border-border-strong text-muted hover:border-gold-line hover:text-text",
              )}
            >
              {q.label}
            </button>
          );
        })}
      </div>

      {/* Pesquisa avançada e ordenação */}
      <div className="flex flex-col gap-2 lg:flex-row">
        <form onSubmit={onSearch} role="search" className="flex flex-1 flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="campo-busca">
            Pesquisar em
          </label>
          <select
            id="campo-busca"
            value={field}
            onChange={(e) => {
              const next = e.target.value as SearchField;
              setField(next);
              if (filters.q) apply({ field: next });
            }}
            className={cn(base, "w-full shrink-0 sm:w-56")}
          >
            {SEARCH_FIELDS.map((f) => (
              <option key={f} value={f}>
                {SEARCH_FIELD_LABEL[f]}
              </option>
            ))}
          </select>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onBlur={() => (search.trim() || undefined) !== filters.q && apply({ q: search.trim() || undefined, field })}
              placeholder="Pesquisar… (todas as palavras, sem diferença de acentos)"
              aria-label="Pesquisar no histórico"
              maxLength={100}
              className={cn(control, "pl-9 text-sm")}
            />
          </div>
        </form>
        <div className="flex gap-2 lg:w-72">
          <label className="sr-only" htmlFor="ordem-historico">
            Ordenar por
          </label>
          <select
            id="ordem-historico"
            value={filters.sort}
            onChange={(e) => {
              const sort = e.target.value as HistorySort;
              apply({ sort, direction: HISTORY_DEFAULT_DIRECTION[sort] });
            }}
            className={cn(control, "min-w-0")}
          >
            {HISTORY_SORTS.map((s) => (
              <option key={s} value={s}>
                Ordenar: {HISTORY_SORT_LABEL[s]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => apply({ direction: filters.direction === "asc" ? "desc" : "asc" })}
            title={filters.direction === "asc" ? "Ordem crescente (clique para inverter)" : "Ordem decrescente (clique para inverter)"}
            aria-label="Inverter a ordem"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-border-strong bg-surface-2 text-muted hover:text-text"
          >
            {filters.direction === "asc" ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Select label="Status" value={filters.status} onChange={set("status")}>
          <option value={CLOSED_GROUP}>Encerrados (concluídos e cancelados)</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select label="Prioridade" value={filters.priorityId} onChange={setNumber("priorityId")}>
          {options.priorities.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select label="Categoria" value={filters.categoryId} onChange={setNumber("categoryId")}>
          {options.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="Setor" value={filters.sectorId} onChange={setNumber("sectorId")}>
          {options.sectors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select
          label="Responsável (atual ou último)"
          value={filters.assigneeId}
          onChange={setNumber("assigneeId")}
          className="col-span-2 md:col-span-2 xl:col-span-2"
        >
          {options.assignees.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {!u.active && " (inativo)"}
            </option>
          ))}
        </Select>
        <DateInput label="Aberto de" value={filters.openedFrom} onChange={set("openedFrom")} />
        <DateInput label="Aberto até" value={filters.openedTo} onChange={set("openedTo")} />
        <DateInput label="Encerrado de" value={filters.closedFrom} onChange={set("closedFrom")} />
        <DateInput label="Encerrado até" value={filters.closedTo} onChange={set("closedTo")} />
      </div>

      {hasFilters && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setField("tudo");
              startTransition(() => router.push(pathname, { scroll: false }));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text"
          >
            <FilterX className="size-3.5" aria-hidden />
            Limpar filtros
          </button>
        </div>
      )}
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  className,
  children,
}: {
  label: string;
  value: string | number | undefined;
  onChange: (value: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={cn(control, value !== undefined && "border-gold-line text-gold-bright")}
      >
        <option value="">Todos</option>
        {children}
      </select>
    </label>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      <input
        type="date"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={cn(control, value && "border-gold-line text-gold-bright")}
      />
    </label>
  );
}
