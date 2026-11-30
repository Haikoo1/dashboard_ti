// Tabela da consulta histórica.
import { RotateCcw, UsersRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatDuration } from "@/modules/dashboard/domain/format";
import { PriorityTag, StatusBadge } from "@/modules/tickets/components/ticket-badges";
import type { HistoryListItem } from "../queries/list";

/** Endereço do histórico de um PR; "origin" leva os filtros atuais para o "Voltar". */
export function historyTicketHref(number: string, origin = ""): string {
  return `/historico/${number}${origin ? `?origem=${encodeURIComponent(origin)}` : ""}`;
}

export function HistoryTable({ items, origin }: { items: HistoryListItem[]; origin: string }) {
  return (
    <div className="-mx-px overflow-x-auto">
      <table className="w-full min-w-[1240px] text-left text-xs">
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
            <Th>Encerramento</Th>
            <Th className="pr-4 text-right sm:pr-5">Resolução</Th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <Row key={t.id} item={t} origin={origin} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ item: t, origin }: { item: HistoryListItem; origin: string }) {
  const href = historyTicketHref(t.number, origin);
  return (
    <tr className="border-b border-border/60 transition-colors last:border-0 hover:bg-surface-2/60">
      <td className="sticky left-0 z-10 bg-surface py-2.5 pr-3 pl-4 font-mono font-medium whitespace-nowrap sm:pl-5">
        <Link href={href} className="text-text hover:text-gold hover:underline">
          {t.number}
        </Link>
      </td>
      <td className="max-w-80 min-w-56 px-3 py-2.5">
        <Link href={href} tabIndex={-1} className="line-clamp-2 font-medium text-text hover:text-gold" title={t.title}>
          {t.title}
        </Link>
        {(t.reopened || t.assignments > 1) && (
          <span className="mt-1 flex flex-wrap gap-1">
            {t.reopened && (
              <Tag title="Reaberto ao menos uma vez" className="bg-warning/12 text-warning">
                <RotateCcw className="size-3" aria-hidden />
                Reaberto
              </Tag>
            )}
            {t.assignments > 1 && (
              <Tag title={`${t.assignments} atribuições de responsável`} className="bg-info/12 text-info">
                <UsersRound className="size-3" aria-hidden />
                {t.assignments} atribuições
              </Tag>
            )}
          </span>
        )}
      </td>
      <Td>{t.requesterName}</Td>
      <Td>{t.sectorName}</Td>
      <Td>{t.categoryName}</Td>
      <td className="px-3 py-2.5">
        <PriorityTag priority={t.priority} />
      </td>
      <Td>
        {t.assignee ? (
          <>
            {t.assignee.name}
            {!t.assignee.current && (
              <span className="ml-1 text-[10px] text-faint" title="Responsável removido; este foi o último registrado">
                (último)
              </span>
            )}
          </>
        ) : (
          <span className="text-faint">Nunca atribuído</span>
        )}
      </Td>
      <td className="px-3 py-2.5">
        <StatusBadge status={t.status} />
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap text-muted" title={formatDateTime(t.openedAt)}>
        {formatDate(t.openedAt)}
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap text-muted" title={t.closedAt ? formatDateTime(t.closedAt) : undefined}>
        {t.closedAt ? formatDate(t.closedAt) : <span className="text-faint">—</span>}
      </td>
      <td className="py-2.5 pr-4 pl-3 text-right whitespace-nowrap text-muted sm:pr-5">
        {t.resolutionMinutes === null ? (
          <span className="text-faint" title={t.status === "CANCELADO" ? "Cancelado: sem resolução" : "Ainda não concluído"}>
            —
          </span>
        ) : (
          formatDuration(t.resolutionMinutes)
        )}
      </td>
    </tr>
  );
}

function Tag({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[10px] font-medium", className)}>
      {children}
    </span>
  );
}

function Th({ children, className }: { children: ReactNode; className?: string }) {
  return <th className={cn("px-3 py-2.5 font-medium whitespace-nowrap", className)}>{children}</th>;
}

function Td({ children }: { children: ReactNode }) {
  return <td className="px-3 py-2.5 whitespace-nowrap text-muted">{children}</td>;
}
