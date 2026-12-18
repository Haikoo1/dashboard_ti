"use client";

// Barra da pesquisa de artigos: termos e filtros, todos no endereço.
import { FilterX, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { KbArticleStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { STATUSES, STATUS_LABEL } from "../domain/rules";
import { SORTS, SORT_LABEL, articleFiltersToQuery, effectiveSort, type ArticleFilters, type Sort } from "../domain/search";

const field = "h-9 w-full rounded-lg border border-border-strong bg-surface-2 px-2.5 text-xs text-text focus:border-gold-line focus:outline-none";

type Choices = {
  categories: { id: number; name: string }[];
  types: { id: number; name: string }[];
  tags: { name: string; displayName: string }[];
  authors: { id: number; name: string }[];
};

export function ArticlesSearchBar({ filters, choices, staff }: { filters: ArticleFilters; choices: Choices; staff: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");

  function apply(changes: Partial<ArticleFilters>) {
    startTransition(() => router.push(`${pathname}${articleFiltersToQuery({ ...filters, ...changes, page: 1 })}`, { scroll: false }));
  }
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Nova pesquisa volta para a ordenação por relevância.
    apply({ q: search.trim() || undefined, sort: undefined });
  }
  const hasFilters = Boolean(
    filters.q || filters.categoryId || filters.typeId || filters.tag || filters.authorId || filters.status || filters.updatedFrom || filters.updatedTo || filters.sort,
  );
  const sorts = SORTS.filter((s) => s !== "relevancia" || filters.q);

  return (
    <div data-pending={isPending ? "" : undefined} className="space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
      <form onSubmit={onSubmit} role="search" className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquise por título, assunto, tag ou texto: ex. trocar toner, VPN, senha…"
            aria-label="Pesquisar artigos"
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

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Categoria" value={filters.categoryId} onChange={(v) => apply({ categoryId: v ? Number(v) : undefined })} options={choices.categories.map((c) => [c.id, c.name])} />
        <Select label="Tipo" value={filters.typeId} onChange={(v) => apply({ typeId: v ? Number(v) : undefined })} options={choices.types.map((t) => [t.id, t.name])} />
        <Select label="Tag" value={filters.tag} onChange={(v) => apply({ tag: v || undefined })} options={choices.tags.map((t) => [t.name, t.displayName])} />
        {staff && <Select label="Autor" value={filters.authorId} onChange={(v) => apply({ authorId: v ? Number(v) : undefined })} options={choices.authors.map((a) => [a.id, a.name])} />}
        {staff && (
          <Select
            label="Situação"
            all="Publicados"
            value={filters.status}
            onChange={(v) => apply({ status: (v || undefined) as KbArticleStatus | undefined })}
            options={STATUSES.filter((s) => s !== "PUBLICADO" && s !== "EM_REVISAO").map((s) => [s, STATUS_LABEL[s]])}
          />
        )}
        <DateInput label="Atualizado de" value={filters.updatedFrom} onChange={(v) => apply({ updatedFrom: v || undefined })} />
        <DateInput label="Atualizado até" value={filters.updatedTo} onChange={(v) => apply({ updatedTo: v || undefined })} />
        <label className="block min-w-0">
          <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">Ordenar por</span>
          <select
            value={effectiveSort(filters)}
            onChange={(e) => apply({ sort: e.target.value as Sort })}
            className={cn(field, filters.sort !== undefined && "border-gold-line text-gold-bright")}
          >
            {sorts.map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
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

function Select({
  label,
  value,
  onChange,
  options,
  all = "Todas",
}: {
  label: string;
  value: string | number | undefined;
  onChange: (value: string) => void;
  options: (readonly [string | number, string])[];
  all?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={cn(field, value !== undefined && "border-gold-line text-gold-bright")}>
        <option value="">{all}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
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
