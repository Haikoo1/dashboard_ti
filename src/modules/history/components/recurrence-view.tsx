// Aba "Recorrentes" do Histórico: problemas que se repetem no departamento.
import { AlertTriangle, Building2, CalendarRange, Info, Layers, Repeat, Tags, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate, formatNumber, formatPercent } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { historyTicketHref } from "../domain/navigation";
import { SIMILARITY_THRESHOLD, formatMonth, type RecurrenceGroup } from "../domain/recurrence";
import { RECURRENCE_PERIOD_LABEL, parseRecurrenceFilters, recurrenceFiltersToQuery } from "../domain/recurrence-filters";
import { RECURRENCE_MAX_TICKETS, getRecurrenceReport, type RecurrenceReport, type ShareRow } from "../queries/recurrence";
import { HistoryAccessDenied, getHistoryAccess } from "./history-access";
import { ExportButtons } from "./export-buttons";
import { RecurrenceFiltersBar } from "./recurrence-filters-bar";

type SearchParams = Record<string, string | string[] | undefined>;

/** Grupos exibidos (os de mais ocorrências); os demais são informados. */
const MAX_GROUPS = 30;
/** PRs listados dentro de cada grupo. */
const MAX_TICKETS_PER_GROUP = 10;

export async function RecurrenceView({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getHistoryAccess();
  if (!access.allowed) return <HistoryAccessDenied viewer={access.viewer} />;

  const { filters, ignored } = parseRecurrenceFilters(searchParams);
  const now = new Date();
  const [report, categories, sectors] = await Promise.all([
    getRecurrenceReport(db, filters, now),
    db.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.sector.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const origin = `/historico/recorrentes${recurrenceFiltersToQuery(filters)}`;
  const periodLabel = report.window.custom
    ? `${report.window.start ? formatDate(report.window.start) : "início"} a ${formatDate(new Date(report.window.end.getTime() - 1))}`
    : RECURRENCE_PERIOD_LABEL[filters.period];

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-muted">
        <Info className="mt-px size-3.5 shrink-0 text-info" aria-hidden />
        Um grupo reúne PRs com títulos semelhantes: depois de ignorar acentos, maiúsculas e palavras como “de” e “não”, eles têm pelo
        menos {formatPercent(SIMILARITY_THRESHOLD * 100)} das palavras em comum. Ter a mesma categoria ou o mesmo setor não basta para
        juntar dois PRs.
      </p>

      {ignored.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Alguns filtros do endereço eram inválidos e foram ignorados: {ignored.join(", ")}.
        </p>
      )}

      <div className="group space-y-4">
        <RecurrenceFiltersBar filters={filters} categories={categories} sectors={sectors} />
        <ExportButtons kind="recorrentes" query={recurrenceFiltersToQuery(filters)} label="Exportar relatório" className="justify-end" />

        <div className="space-y-4 transition-opacity group-has-data-pending:opacity-50">
          {report.limited && (
            <p role="status" className="flex items-center gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />O período tem mais de {formatNumber(RECURRENCE_MAX_TICKETS)} PRs: foram
              analisados os {formatNumber(RECURRENCE_MAX_TICKETS)} mais recentes. Use um período menor ou filtros para analisar todos.
            </p>
          )}

          {report.analyzed === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
              <Repeat className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
              <p className="mt-3 text-sm font-medium text-muted">Nenhum PR aberto no período</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-faint">Escolha um período maior ou remova filtros.</p>
            </div>
          ) : (
            <>
              <Summary report={report} periodLabel={periodLabel} />
              <div className="grid items-start gap-4 lg:grid-cols-3">
                <ShareCard icon={Tags} title="Categorias com mais repetição" rows={report.byCategory} />
                <ShareCard icon={Building2} title="Setores com maior incidência" rows={report.bySector} />
                <MonthsCard report={report} />
              </div>
              <Groups groups={report.groups} origin={origin} min={filters.min} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Summary({ report, periodLabel }: { report: RecurrenceReport; periodLabel: string }) {
  const share = report.analyzed > 0 ? (report.recurringTickets / report.analyzed) * 100 : 0;
  const top = report.groups[0];
  return (
    <section aria-label="Resumo da recorrência" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      <Metric icon={CalendarRange} label={`PRs analisados (${periodLabel.toLowerCase()})`} value={formatNumber(report.analyzed)} />
      <Metric icon={Layers} label="Problemas recorrentes (grupos)" value={formatNumber(report.groups.length)} />
      <Metric icon={Repeat} label="PRs em problemas recorrentes" value={`${formatNumber(report.recurringTickets)} (${formatPercent(share)})`} />
      <Metric icon={AlertTriangle} label={top ? `Mais registrado: “${top.label}”` : "Problema mais registrado"} value={top ? `${formatNumber(top.count)} PRs` : "—"} />
    </section>
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-4" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-lg leading-tight font-semibold">{value}</span>
        <span className="line-clamp-2 block text-[11px] leading-snug text-muted" title={label}>
          {label}
        </span>
      </span>
    </div>
  );
}

function CardShell({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-gold" aria-hidden />
        {title}
      </h3>
      {children}
    </section>
  );
}

function ShareCard({ icon, title, rows }: { icon: LucideIcon; title: string; rows: ShareRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <CardShell icon={icon} title={title}>
      <ul className="space-y-2.5 text-xs">
        {rows.slice(0, 6).map((r) => (
          <li key={r.name}>
            <p className="flex justify-between gap-2">
              <span className="truncate text-text">{r.name}</span>
              <span className="shrink-0 text-muted">
                {formatNumber(r.recurring)} <span className="text-faint">de {formatNumber(r.total)}</span>
              </span>
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div className="relative h-full rounded-full bg-gold/25" style={{ width: `${(r.total / max) * 100}%` }}>
                <div className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: `${r.total > 0 ? (r.recurring / r.total) * 100 : 0}%` }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-faint">Barra clara: total de PRs. Barra dourada: PRs em problemas recorrentes.</p>
    </CardShell>
  );
}

function MonthsCard({ report }: { report: RecurrenceReport }) {
  const top = [...report.monthly].sort((a, b) => b.recurring - a.recurring || b.month.localeCompare(a.month)).slice(0, 6);
  const max = Math.max(1, ...top.map((m) => m.recurring));
  return (
    <CardShell icon={CalendarRange} title="Períodos de maior recorrência">
      <ul className="space-y-2.5 text-xs">
        {top.map((m) => (
          <li key={m.month}>
            <p className="flex justify-between gap-2">
              <span className="text-text">{formatMonth(m.month)}</span>
              <span className="text-muted">
                {formatNumber(m.recurring)} <span className="text-faint">de {formatNumber(m.total)}</span>
              </span>
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div className="h-full rounded-full bg-gold" style={{ width: `${(m.recurring / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-faint">Meses com mais PRs de problemas recorrentes.</p>
    </CardShell>
  );
}

function Groups({ groups, origin, min }: { groups: RecurrenceGroup[]; origin: string; min: number }) {
  if (groups.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
        <Layers className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
        <p className="mt-3 text-sm font-medium text-muted">Nenhum problema recorrente</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-faint">Nenhum grupo de PRs semelhantes chegou a {min} ocorrências no período.</p>
      </div>
    );
  }
  return (
    <section aria-label="Problemas recorrentes" className="space-y-3">
      <h3 className="text-xs text-faint">
        {groups.length > MAX_GROUPS
          ? `Mostrando os ${MAX_GROUPS} problemas com mais ocorrências, de ${formatNumber(groups.length)}.`
          : `${formatNumber(groups.length)} ${groups.length === 1 ? "problema recorrente" : "problemas recorrentes"}, do mais frequente para o menos.`}
      </h3>
      <ol className="grid gap-3 xl:grid-cols-2">
        {groups.slice(0, MAX_GROUPS).map((g, i) => (
          <GroupCard key={`${g.label}-${i}`} group={g} rank={i + 1} origin={origin} />
        ))}
      </ol>
    </section>
  );
}

function GroupCard({ group: g, rank, origin }: { group: RecurrenceGroup; rank: number; origin: string }) {
  const titles = new Set(g.tickets.map((t) => t.title)).size;
  return (
    <li className="animate-fade-in rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] text-faint">#{rank}</p>
          <h4 className="text-sm font-semibold break-words text-text">{g.label}</h4>
          {titles > 1 && <p className="text-[11px] text-faint">e mais {titles - 1} títulos semelhantes</p>}
        </div>
        <span className="shrink-0 rounded-lg border border-gold-line bg-gold-soft px-2.5 py-1 text-center">
          <span className="block text-base leading-tight font-semibold text-gold-bright">{formatNumber(g.count)}</span>
          <span className="block text-[10px] text-gold">ocorrências</span>
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-faint">Período</dt>
          <dd className="text-text">
            {formatDate(g.firstAt)} a {formatDate(g.lastAt)}
          </dd>
        </div>
        <div>
          <dt className="text-faint">Pico</dt>
          <dd className="text-text">
            {formatMonth(g.peak.month)} <span className="text-faint">({g.peak.count})</span>
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-faint">Categorias</dt>
          <dd className="truncate text-text" title={g.categories.map((c) => `${c.name} (${c.count})`).join(", ")}>
            {g.categories.map((c) => c.name).join(", ")}
          </dd>
        </div>
      </dl>
      <div className="mt-2.5 flex flex-wrap gap-1">
        {g.sectors.slice(0, 5).map((s) => (
          <span key={s.name} className="rounded bg-surface-3 px-1.5 py-0.5 text-[10px] text-muted">
            {s.name} · {s.count}
          </span>
        ))}
        {g.sectors.length > 5 && <span className="px-1 text-[10px] text-faint">+{g.sectors.length - 5} setores</span>}
      </div>
      <details className="mt-3 border-t border-border pt-2.5">
        <summary className="cursor-pointer text-xs font-medium text-gold hover:underline">
          Ver os PRs semelhantes{g.count > MAX_TICKETS_PER_GROUP ? ` (os ${MAX_TICKETS_PER_GROUP} mais recentes)` : ""}
        </summary>
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1 text-xs">
          {g.tickets.slice(0, MAX_TICKETS_PER_GROUP).map((t) => (
            <li key={t.id} className="flex items-baseline justify-between gap-2">
              {/* <a> simples: com dezenas de grupos, centenas de <Link> deixavam a página lenta. */}
              <a href={historyTicketHref(t.number, origin)} className="min-w-0 truncate hover:text-gold">
                <span className="font-mono text-gold">{t.number}</span> <span className="text-muted">{t.title}</span>
              </a>
              <span className="shrink-0 text-[11px] text-faint">
                {formatDate(t.openedAt)} · {t.sectorName}
              </span>
            </li>
          ))}
        </ul>
        {g.count > MAX_TICKETS_PER_GROUP && (
          <p className="mt-1.5 text-[11px] text-faint">
            e mais {formatNumber(g.count - MAX_TICKETS_PER_GROUP)} PRs. A lista completa está na exportação (Excel).
          </p>
        )}
      </details>
    </li>
  );
}
