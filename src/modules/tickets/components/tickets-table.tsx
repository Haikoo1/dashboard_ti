// Tabela da listagem de PRs, com paginação.
import { Flame } from "lucide-react";
import Link from "next/link";
import { Pagination as SharedPagination, pageWindow } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/modules/dashboard/domain/format";
import { listFiltersToQuery, type TicketListFilters } from "../domain/list-filters";
import type { TicketListItem, TicketListResult } from "../queries/list";
import { PriorityTag, SlaTag, StatusBadge } from "./ticket-badges";

export function TicketsTable({ result }: { result: TicketListResult }) {
  return (
    <div className="-mx-px overflow-x-auto">
      <table className="w-full min-w-[1200px] text-left text-xs">
        <thead className="text-faint">
          <tr className="border-b border-border">
            <Th className="sticky left-0 z-10 bg-surface pl-4 sm:pl-5">Número</Th>
            <Th>Título</Th>
            <Th>Solicitante</Th>
            <Th>Setor</Th>
            <Th>Categoria</Th>
            <Th>Prioridade</Th>
            <Th>Responsável</Th>
            <Th>Status</Th>
            <Th>Abertura</Th>
            <Th>Prazo</Th>
            <Th className="pr-4 sm:pr-5">Situação do prazo</Th>
          </tr>
        </thead>
        <tbody>
          {result.items.map((t) => (
            <Row key={t.id} ticket={t} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ ticket: t }: { ticket: TicketListItem }) {
  const overdue = t.sla.kind === "atrasado";
  return (
    <tr
      className={cn(
        "border-b border-border/60 transition-colors last:border-0 hover:bg-surface-2/60",
        t.critical && "bg-danger-soft/40",
      )}
    >
      <td
        className={cn(
          "sticky left-0 z-10 border-l-2 py-2.5 pr-3 pl-3.5 font-mono font-medium whitespace-nowrap sm:pl-4.5",
          t.critical ? "border-l-danger bg-[color-mix(in_oklab,var(--surface)_85%,var(--danger))]" : "border-l-transparent bg-surface",
        )}
      >
        <Link href={`/prs/${t.number}`} className="inline-flex items-center gap-1.5 text-text hover:text-gold hover:underline">
          {t.critical && <Flame className="size-3.5 text-danger" aria-label="Crítico" />}
          {t.number}
        </Link>
      </td>
      <td className="max-w-80 min-w-56 px-3 py-2.5">
        {/* Fora da ordem do Tab: o número já leva aos detalhes. */}
        <Link href={`/prs/${t.number}`} tabIndex={-1} className="line-clamp-2 font-medium text-text hover:text-gold" title={t.title}>
          {t.title}
        </Link>
      </td>
      <Td>{t.requesterName}</Td>
      <Td>{t.sectorName}</Td>
      <Td>{t.categoryName}</Td>
      <td className="px-3 py-2.5">
        <PriorityTag priority={t.priority} />
      </td>
      <Td>{t.assigneeName ?? <span className="text-warning">Sem responsável</span>}</Td>
      <td className="px-3 py-2.5">
        <StatusBadge status={t.status} />
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap text-muted" title={formatDateTime(t.openedAt)}>
        {formatDate(t.openedAt)}
      </td>
      <td className={cn("px-3 py-2.5 whitespace-nowrap", overdue ? "font-medium text-danger" : "text-muted")}>
        {formatDateTime(t.dueAt)}
      </td>
      <td className="py-2.5 pr-4 pl-3 sm:pr-5">
        <SlaTag sla={t.sla} />
      </td>
    </tr>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return <th className={cn("px-3 py-2.5 font-medium whitespace-nowrap", className)}>{children}</th>;
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-2.5 whitespace-nowrap text-muted">{children}</td>;
}

export function Pagination({ result, filters }: { result: TicketListResult; filters: TicketListFilters }) {
  return (
    <SharedPagination
      page={result.page}
      pageCount={result.pageCount}
      pageSize={result.pageSize}
      total={result.total}
      href={(page) => `/prs${listFiltersToQuery({ ...filters, page })}`}
    />
  );
}

export { pageWindow };
