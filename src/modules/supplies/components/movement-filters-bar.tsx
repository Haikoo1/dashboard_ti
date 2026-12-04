"use client";

// Pesquisa, filtros e ordem do histórico. Tudo fica no endereço; mudar volta à página 1.
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { movementFiltersToQuery, type MovementFilters } from "../domain/movement-filters";
import { MOVEMENT_LABEL, MOVEMENT_TYPES } from "../domain/movements";
import type { MovementFilterChoices } from "../queries/movements";

const control = "h-9 min-w-0 rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

export function MovementFiltersBar({ filters, choices }: { filters: MovementFilters; choices: MovementFilterChoices }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q);
  const [ticket, setTicket] = useState(filters.ticket ?? "");
  const filtered = Boolean(movementFiltersToQuery({ ...filters, order: "recentes", page: 1 }));

  function apply(changes: Partial<MovementFilters>) {
    startTransition(() => router.push(`${pathname}${movementFiltersToQuery({ ...filters, ...changes, page: 1 })}`, { scroll: false }));
  }
  const applyText = () => {
    const q = search.trim();
    const pr = ticket.trim().toUpperCase() || null;
    if (q !== filters.q || pr !== filters.ticket) apply({ q, ticket: pr });
  };
  const pick = (value: string) => (value ? Number(value) : null);
  const byId = (label: string, empty: string, value: number | null, options: { id: number; name: string }[], change: (id: number | null) => void) =>
    (options.length > 0 || value !== null) && (
      <Select label={label} empty={empty} value={value ?? ""} onChange={(v) => change(pick(v))}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    );

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyText();
        }}
        role="search"
        className="flex flex-wrap gap-2"
      >
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={applyText} placeholder="Pesquisar por suprimento, justificativa, destino…" aria-label="Pesquisar movimentações" maxLength={100} className={cn(control, "w-full pl-9 text-sm")} />
        </div>
        <input value={ticket} onChange={(e) => setTicket(e.target.value)} onBlur={applyText} placeholder="PR-AAAA-NNNN" aria-label="Filtrar por PR" maxLength={20} className={cn(control, "w-36")} />
        <button type="submit" className="sr-only">
          Pesquisar
        </button>
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {byId("Suprimento", "Todos os suprimentos", filters.supplyId, choices.supplies, (supplyId) => apply({ supplyId }))}
        <Select label="Tipo" empty="Todos os tipos" value={filters.type ?? ""} onChange={(v) => apply({ type: MOVEMENT_TYPES.find((t) => t === v) ?? null })}>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABEL[t]}
            </option>
          ))}
        </Select>
        {byId("Responsável", "Todos os responsáveis", filters.actorId, choices.actors, (actorId) => apply({ actorId }))}
        {byId("Impressora", "Todas as impressoras", filters.printerId, choices.printers, (printerId) => apply({ printerId }))}
        {byId("Setor", "Todos os setores", filters.sectorId, choices.sectors, (sectorId) => apply({ sectorId }))}
        <DateInput label="De" value={filters.from} onChange={(from) => apply({ from })} />
        <DateInput label="Até" value={filters.to} onChange={(to) => apply({ to })} />
        <Select label="Ordem" value={filters.order} onChange={(v) => apply({ order: v as MovementFilters["order"] })}>
          <option value="recentes">Mais recentes primeiro</option>
          <option value="antigas">Mais antigas primeiro</option>
          <option value="quantidade">Maior quantidade</option>
        </Select>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setTicket("");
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

function DateInput({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <label className={cn(control, "flex items-center gap-2 text-faint")}>
      {label}
      <input type="date" defaultValue={value ?? ""} key={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="min-w-0 flex-1 bg-transparent text-text focus:outline-none" />
    </label>
  );
}
