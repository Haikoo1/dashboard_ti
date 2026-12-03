// Conteúdo da página /historico: resumo, filtros e tabela histórica.
import { CircleCheck, CircleX, History, Inbox, RotateCcw, SearchX, Timer, type LucideIcon } from "lucide-react";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDuration, formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { getFilterOptions } from "@/modules/tickets/queries/list";
import { hasHistoryFilters, historyFiltersToQuery, parseHistoryFilters } from "../domain/filters";
import { listHistory, type HistorySummary } from "../queries/list";
import { HistoryAccessDenied, getHistoryAccess } from "./history-access";
import { ExportButtons } from "./export-buttons";
import { HistoryFiltersBar } from "./history-filters-bar";
import { HistoryTable } from "./history-table";

type SearchParams = Record<string, string | string[] | undefined>;

export async function HistoryView({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getHistoryAccess();
  if (!access.allowed) return <HistoryAccessDenied viewer={access.viewer} />;

  const { filters, ignored } = parseHistoryFilters(searchParams);
  const [result, options, totalTickets] = await Promise.all([listHistory(db, filters), getFilterOptions(db), db.ticket.count()]);
  const filtered = hasHistoryFilters(filters);

  return (
    <>
      <SummaryCards summary={result.summary} filtered={filtered} />
      <ExportButtons kind="listagem" query={historyFiltersToQuery(filters)} label="Exportar resultado" className="justify-end" />

      {ignored.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Alguns filtros do endereço eram inválidos e foram ignorados: {ignored.join(", ")}.
        </p>
      )}

      <div className="group space-y-4">
        <HistoryFiltersBar filters={filters} options={options} hasFilters={filtered} />
        <section
          aria-label="Resultado da consulta histórica"
          className="animate-fade-in overflow-hidden rounded-xl border border-border bg-surface transition-opacity group-has-data-pending:opacity-50"
        >
          {result.summary.total === 0 ? (
            <Empty noTickets={totalTickets === 0} />
          ) : (
            <>
              <HistoryTable items={result.items} origin={`/historico${historyFiltersToQuery({ ...filters, page: result.page })}`} />
              <Pagination
                page={result.page}
                pageCount={result.pageCount}
                pageSize={result.pageSize}
                total={result.summary.total}
                href={(page) => `/historico${historyFiltersToQuery({ ...filters, page })}`}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}

function SummaryCards({ summary, filtered }: { summary: HistorySummary; filtered: boolean }) {
  const scope = filtered ? "No resultado da consulta" : "Todos os PRs";
  return (
    <section aria-label="Resumo da consulta" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      <Card icon={Inbox} label="PRs" value={formatNumber(summary.total)} hint={scope} />
      <Card icon={CircleCheck} label="Concluídos" value={formatNumber(summary.concluded)} hint={scope} />
      <Card icon={CircleX} label="Cancelados" value={formatNumber(summary.cancelled)} hint={scope} />
      <Card icon={RotateCcw} label="Reabertos" value={formatNumber(summary.reopened)} hint="Ao menos uma reabertura" />
      <Card
        icon={Timer}
        label="Tempo médio de resolução"
        value={summary.avgResolutionMinutes === null ? "—" : formatDuration(summary.avgResolutionMinutes)}
        hint="Da abertura à conclusão (tempo corrido)"
      />
    </section>
  );
}

function Card({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint: string }) {
  return (
    <div className="animate-fade-up flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-4" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-lg leading-tight font-semibold tracking-tight">{value}</span>
        <span className="block truncate text-[11px] text-muted">{label}</span>
        <span className="block truncate text-[10px] text-faint">{hint}</span>
      </span>
    </div>
  );
}

function Empty({ noTickets }: { noTickets: boolean }) {
  const Icon = noTickets ? History : SearchX;
  return (
    <div className="px-6 py-14 text-center">
      <Icon className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
      <p className="mt-3 text-sm font-medium text-muted">{noTickets ? "Ainda não há PRs registrados" : "Nenhum PR encontrado"}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-faint">
        {noTickets
          ? "O histórico começa a ser formado assim que os primeiros PRs forem abertos."
          : "Nenhum PR atende a todos os filtros. Remova algum filtro ou use outros termos de pesquisa."}
      </p>
    </div>
  );
}

export function HistoryViewSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-[4.5rem] animate-pulse rounded-xl bg-surface" />
        ))}
      </div>
      <div className="h-40 animate-pulse rounded-xl bg-surface" />
      <div className="h-96 animate-pulse rounded-xl bg-surface" />
    </div>
  );
}
