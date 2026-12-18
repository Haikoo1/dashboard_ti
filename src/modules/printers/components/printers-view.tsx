// Conteúdo de /impressoras/lista, montado no servidor a cada acesso.
import { ArrowDown, ArrowUp, Pencil, Plus, Printer, SearchX } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate, formatDateTime, formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PAGE_SIZE, defaultDirection, hasActiveFilters, listFiltersToQuery, parseListFilters, type PrinterListFilters, type SortKey } from "../domain/list-filters";
import { deletePrinterRowAction } from "../actions";
import { canRegisterPrinters } from "../domain/rules";
import { getListOptions } from "../queries/catalog";
import { listPrinters, type PrinterListItem } from "../queries/list";
import { DeleteDialog } from "./delete-dialog";
import { PrinterFiltersBar } from "./printer-filters-bar";
import { PrinterStatusBadge } from "./printer-status-badge";
import { PrintersAccessDenied, getPrintersAccess } from "./printers-access";

type SearchParams = Record<string, string | string[] | undefined>;

export async function PrintersView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getPrintersAccess();
  if (!access.allowed) return <PrintersAccessDenied viewer={access.viewer} />;

  const { filters, ignored } = parseListFilters(searchParams);
  const [options, result, total] = await Promise.all([
    getListOptions(db),
    listPrinters(db, filters),
    db.printer.count({ where: { excludedAt: null } }),
  ]);
  const canRegister = canRegisterPrinters(access.viewer.role);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {formatNumber(total)} {total === 1 ? "impressora cadastrada" : "impressoras cadastradas"}
        </p>
        {canRegister && (
          <Link href="/impressoras/nova" className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright">
            <Plus className="size-4" aria-hidden />
            Nova impressora
          </Link>
        )}
      </div>

      {ignored.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Alguns filtros do endereço eram inválidos e foram ignorados: {ignored.join(", ")}.
        </p>
      )}

      <div className="group space-y-4">
        <PrinterFiltersBar filters={filters} options={options} />
        <section aria-label="Lista de impressoras" className="animate-fade-in overflow-hidden rounded-xl border border-border bg-surface transition-opacity group-has-data-pending:opacity-50">
          {result.total === 0 ? (
            <Empty filtered={hasActiveFilters(filters)} canRegister={canRegister} />
          ) : (
            <>
              <Table items={result.items} filters={filters} canRegister={canRegister} />
              <Pagination
                page={result.page}
                pageCount={result.pageCount}
                pageSize={PAGE_SIZE}
                total={result.total}
                noun="impressoras"
                href={(page) => `/impressoras/lista${listFiltersToQuery({ ...filters, page })}`}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}

const COLUMNS: [SortKey, string][] = [
  ["identificacao", "Identificação"],
  ["fabricante", "Fabricante"],
  ["modelo", "Modelo"],
  ["patrimonio", "Patrimônio"],
  ["serie", "Série"],
  ["setor", "Setor"],
  ["localizacao", "Localização"],
  ["ip", "Endereço IP"],
  ["status", "Status"],
  ["atualizacao", "Atualização"],
];

function Table({ items, filters, canRegister }: { items: PrinterListItem[]; filters: PrinterListFilters; canRegister: boolean }) {
  const sortHref = (sort: SortKey) => {
    const direction = filters.sort !== sort ? defaultDirection(sort) : filters.direction === "asc" ? "desc" : "asc";
    return `/impressoras/lista${listFiltersToQuery({ ...filters, sort, direction, page: 1 })}`;
  };
  const Arrow = filters.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <div className="-mx-px overflow-x-auto">
      <table className="w-full min-w-[1150px] text-left text-xs">
        <thead className="text-faint">
          <tr className="border-b border-border">
            {COLUMNS.map(([key, label]) => (
              <th key={key} aria-sort={filters.sort === key ? (filters.direction === "asc" ? "ascending" : "descending") : undefined} className="px-3 py-2.5 font-medium whitespace-nowrap first:pl-4 sm:first:pl-5">
                <Link href={sortHref(key)} scroll={false} className={cn("inline-flex items-center gap-1 hover:text-text", filters.sort === key && "text-gold")}>
                  {label}
                  {filters.sort === key && <Arrow className="size-3" aria-hidden />}
                </Link>
              </th>
            ))}
            <th className="sticky right-0 bg-surface py-2.5 pr-4 pl-3 sm:pr-5" aria-label="Ações" />
          </tr>
        </thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id} className={cn("border-b border-border/60 transition-colors last:border-0 hover:bg-surface-2/60", p.status === "INATIVA" && "opacity-60")}>
              <td className="py-2.5 pr-3 pl-4 font-medium whitespace-nowrap sm:pl-5">
                <Link href={`/impressoras/${p.id}`} className="text-text hover:text-gold hover:underline">
                  {p.name}
                </Link>
              </td>
              <Cell>{p.manufacturerName}</Cell>
              <Cell>{p.modelName}</Cell>
              <Cell mono>{p.assetTag}</Cell>
              <Cell mono>{p.serialNumber}</Cell>
              <Cell>{p.sectorName}</Cell>
              <Cell>{[p.location, p.room].filter(Boolean).join(" · ")}</Cell>
              <Cell mono>{p.ipAddress}</Cell>
              <td className="px-3 py-2.5">
                <PrinterStatusBadge status={p.status} />
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-muted" title={formatDateTime(p.updatedAt)}>
                {formatDate(p.updatedAt)}
              </td>
              {/* Fixa à direita: a tabela rola na horizontal e as ações não podem sumir. */}
              <td className="sticky right-0 bg-surface py-2.5 pr-4 pl-3 sm:pr-5">
                <div className="flex justify-end gap-1">
                  <Link href={`/impressoras/${p.id}/editar`} aria-label={`Editar ${p.name}`} className="inline-block rounded-md p-1.5 text-faint hover:bg-surface-3 hover:text-text">
                    <Pencil className="size-3.5" />
                  </Link>
                  {canRegister && <DeleteDialog id={p.id} name={p.name} action={deletePrinterRowAction} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ children, mono = false }: { children: ReactNode; mono?: boolean }) {
  return <td className={cn("px-3 py-2.5 text-muted", mono && "font-mono whitespace-nowrap")}>{children || <span className="text-faint">—</span>}</td>;
}

function Empty({ filtered, canRegister }: { filtered: boolean; canRegister: boolean }) {
  const Icon = filtered ? SearchX : Printer;
  return (
    <div className="px-6 py-14 text-center">
      <Icon className="mx-auto size-7 text-gold-dim" strokeWidth={1.6} aria-hidden />
      <p className="mt-3 text-sm font-medium text-muted">{filtered ? "Nenhuma impressora encontrada" : "Nenhuma impressora cadastrada"}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-faint">
        {filtered ? "Ajuste a pesquisa ou os filtros." : canRegister ? "Cadastre o fabricante e o modelo no Catálogo e depois a impressora." : "O cadastro é feito por um administrador."}
      </p>
    </div>
  );
}

export function PrintersSkeleton() {
  return <div aria-hidden className="h-72 animate-pulse rounded-xl border border-border bg-surface" />;
}
