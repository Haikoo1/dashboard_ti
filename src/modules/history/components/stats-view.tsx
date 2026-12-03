// Aba "Estatísticas" do Histórico: indicadores, gráficos e comparação de períodos.
// Mesmas regras do Dashboard (concluídos no período, tempo de resolução, "no prazo").
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CircleCheck,
  CircleX,
  GitCompareArrows,
  Inbox,
  Minus,
  Repeat,
  RotateCcw,
  Target,
  Timer,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { ComparisonLine } from "@/modules/dashboard/components/indicator-card";
import type { Comparison } from "@/modules/dashboard/domain/comparison";
import { describeComparison, formatDuration, formatNumber, formatPercent, type TrendMeaning } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { comparePeriods, type ComparisonResult } from "../domain/stats-compare";
import {
  COMPARISON_LABEL,
  parseStatsFilters,
  resolveComparison,
  resolveStatsPeriod,
  statsFiltersToQuery,
  type LabeledWindow,
} from "../domain/stats-period";
import { getHistoryStats, type HistoryStats } from "../queries/stats";
import { HistoryAccessDenied, getHistoryAccess } from "./history-access";
import { HorizontalBarChart, MonthlyLegend, MonthlyVolumeChart, SlaTrendChart } from "./stats-charts";
import { STATS_COLOR } from "./stats-colors";
import { ExportButtons } from "./export-buttons";
import { ComparisonBar, StatsPeriodBar } from "./stats-filters-bar";

type SearchParams = Record<string, string | string[] | undefined>;

export async function StatsView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getHistoryAccess();
  if (!access.allowed) return <HistoryAccessDenied viewer={access.viewer} />;

  const now = new Date();
  const { filters, ignored } = parseStatsFilters(searchParams);
  const period = resolveStatsPeriod(filters, now);
  const comparison = resolveComparison(filters, now);
  const [stats, current, previous] = await Promise.all([
    getHistoryStats(db, period.window),
    getHistoryStats(db, comparison.current),
    getHistoryStats(db, comparison.previous),
  ]);
  const notices = [
    ...(ignored.length > 0 ? [`Alguns parâmetros do endereço eram inválidos e foram ignorados: ${ignored.join(", ")}.`] : []),
    ...(period.error ? [period.error] : []),
    ...(comparison.error ? [comparison.error] : []),
  ];

  return (
    <div className="space-y-4">
      {notices.map((n) => (
        <p key={n} role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          {n}
        </p>
      ))}

      <div className="group space-y-4">
        <StatsPeriodBar filters={filters} />
        <ExportButtons kind="estatisticas" query={statsFiltersToQuery(filters)} label="Exportar indicadores e comparação" className="justify-end" />
        <div className="space-y-4 transition-opacity group-has-data-pending:opacity-50">
          <p className="text-xs text-faint">
            Período analisado: <span className="text-text">{period.window.label}</span>
          </p>
          {stats.registered + stats.concluded + stats.cancelled === 0 ? (
            <Empty text="Nenhum PR registrado, concluído ou cancelado no período. Escolha um período maior." />
          ) : (
            <PeriodStats stats={stats} />
          )}
        </div>
      </div>

      <section aria-labelledby="comparacao-titulo" className="space-y-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <h3 id="comparacao-titulo" className="flex items-center gap-2 text-sm font-semibold">
          <GitCompareArrows className="size-4 text-gold" aria-hidden />
          Comparação de períodos
        </h3>
        <div className="group space-y-4">
          <ComparisonBar filters={filters} />
          <div className="transition-opacity group-has-data-pending:opacity-50">
            <ComparisonTable
              title={COMPARISON_LABEL[filters.compare]}
              current={comparison.current}
              previous={comparison.previous}
              result={comparePeriods(current, previous)}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Indicadores e gráficos do período
// ---------------------------------------------------------------------------

function PeriodStats({ stats }: { stats: HistoryStats }) {
  return (
    <>
      <section aria-label="Indicadores do período" className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Metric icon={Inbox} label="PRs registrados" value={formatNumber(stats.registered)} />
        <Metric icon={CircleCheck} label="PRs concluídos" value={formatNumber(stats.concluded)} />
        <Metric icon={CircleX} label="PRs cancelados" value={formatNumber(stats.cancelled)} />
        <Metric icon={RotateCcw} label="PRs reabertos" value={formatNumber(stats.reopened)} />
        <Metric
          icon={Timer}
          label="Tempo médio de resolução"
          value={stats.avgResolutionMinutes === null ? "—" : formatDuration(stats.avgResolutionMinutes)}
        />
        <Metric
          icon={Target}
          label={`Dentro do SLA (${formatNumber(stats.onTime)} de ${formatNumber(stats.onTime + stats.late)})`}
          value={stats.onTimePercent === null ? "—" : formatPercent(stats.onTimePercent)}
        />
        <Metric
          icon={UsersRound}
          label="Trocas de responsável por PR (média)"
          value={stats.avgAssigneeChanges === null ? "—" : stats.avgAssigneeChanges.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
        />
        <Metric icon={Repeat} label="Problema mais recorrente" value={stats.topRecurring[0] ? `${stats.topRecurring[0].count} PRs` : "—"} hint={stats.topRecurring[0]?.label} />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Volume por mês" subtitle="Registrados, concluídos, cancelados e reaberturas em cada mês" action={<MonthlyLegend />}>
          <MonthlyVolumeChart points={stats.monthly} />
        </Card>
        <Card title="Cumprimento do SLA por mês" subtitle="% das conclusões do mês dentro do prazo">
          <SlaTrendChart points={stats.monthly} />
        </Card>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
        <Card title="Distribuição por prioridade" subtitle="PRs registrados no período">
          <HorizontalBarChart
            label="PRs registrados por prioridade"
            items={stats.byPriority.map((p) => ({ name: p.name, value: p.registered, color: p.color }))}
          />
        </Card>
        <Card title="Distribuição por categoria" subtitle="PRs registrados no período">
          <HorizontalBarChart label="PRs registrados por categoria" items={stats.byCategory.map((c) => ({ name: c.name, value: c.registered }))} />
        </Card>
        <Card title="Distribuição por setor" subtitle="PRs registrados no período">
          <HorizontalBarChart label="PRs registrados por setor" items={stats.bySector.map((s) => ({ name: s.name, value: s.registered }))} />
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Tempo médio de resolução por categoria" subtitle="Conclusões do período, com o % dentro do prazo">
          <HorizontalBarChart
            label="Tempo médio de resolução por categoria"
            format="duration"
            color={STATS_COLOR.concluded}
            items={stats.byCategory
              .filter((c) => c.avgResolutionMinutes !== null)
              .sort((a, b) => b.avgResolutionMinutes! - a.avgResolutionMinutes!)
              .map((c) => ({
                name: c.name,
                value: c.avgResolutionMinutes!,
                detail: `${formatNumber(c.concluded)} conclusões · ${c.onTimePercent === null ? "—" : formatPercent(c.onTimePercent)} no prazo`,
              }))}
          />
        </Card>
        <div className="space-y-4">
          <Card title="Técnicos com mais atendimentos" subtitle="Conclusões no período (responsável no momento da conclusão)">
            {stats.topTechnicians.length === 0 ? (
              <p className="py-3 text-center text-sm text-faint">Nenhuma conclusão no período.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-faint">
                  <tr className="border-b border-border text-left">
                    <th className="py-1.5 font-medium">Técnico</th>
                    <th className="py-1.5 text-right font-medium">Concluídos</th>
                    <th className="py-1.5 text-right font-medium">Tempo médio</th>
                    <th className="py-1.5 text-right font-medium">No prazo</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.topTechnicians.map((t) => (
                    <tr key={t.name} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 text-text">{t.name}</td>
                      <td className="py-1.5 text-right text-muted">{formatNumber(t.concluded)}</td>
                      <td className="py-1.5 text-right text-muted">{t.avgResolutionMinutes === null ? "—" : formatDuration(t.avgResolutionMinutes)}</td>
                      <td className="py-1.5 text-right text-muted">{t.onTimePercent === null ? "—" : formatPercent(t.onTimePercent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card
            title="Problemas mais recorrentes"
            subtitle="Grupos de PRs com títulos semelhantes (3 ou mais)"
            action={
              <Link href="/historico/recorrentes" className="inline-flex items-center gap-1 text-xs font-medium text-gold hover:underline">
                Ver análise
                <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          >
            {stats.topRecurring.length === 0 ? (
              <p className="py-3 text-center text-sm text-faint">Nenhum problema com 3 ou mais ocorrências no período.</p>
            ) : (
              <ol className="space-y-1.5 text-xs">
                {stats.topRecurring.map((g, i) => (
                  <li key={g.label} className="flex justify-between gap-2">
                    <span className="truncate text-text">
                      <span className="text-faint">{i + 1}.</span> {g.label}
                    </span>
                    <span className="shrink-0 text-muted">{formatNumber(g.count)} PRs</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Comparação
// ---------------------------------------------------------------------------

function ComparisonTable({
  title,
  current,
  previous,
  result,
}: {
  title: string;
  current: LabeledWindow;
  previous: LabeledWindow;
  result: ComparisonResult;
}) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">
        <span className="font-medium text-text">{title}:</span> <span className="text-gold-bright">{current.label}</span> comparado com{" "}
        <span className="text-text">{previous.label}</span>
        {title !== COMPARISON_LABEL.personalizado && <span className="text-faint"> (mesmo tempo decorrido em cada período)</span>}
      </p>
      {!result.sufficient && (
        <p role="status" className="rounded-lg border border-border bg-bg/40 px-3 py-2 text-xs text-faint">
          Sem dados suficientes: o período de comparação não tem PRs registrados nem concluídos, então não há variação a mostrar.
        </p>
      )}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        <CompareCard label="PRs registrados" value={result.registered} meaning="neutral" />
        <CompareCard label="PRs concluídos" value={result.concluded} meaning="higher-is-better" />
        <CompareCard label="PRs cancelados" value={result.cancelled} meaning="neutral" />
        <CompareCard label="PRs reabertos" value={result.reopened} meaning="lower-is-better" />
        {result.avgResolution ? (
          <CompareCard label="Tempo médio de resolução" value={result.avgResolution} meaning="lower-is-better" format={formatDuration} />
        ) : (
          <NoCompare label="Tempo médio de resolução" reason="Sem conclusões em um dos períodos." />
        )}
        {result.onTimePoints ? (
          <PointsCard label="Cumprimento do SLA" points={result.onTimePoints} />
        ) : (
          <NoCompare label="Cumprimento do SLA" reason="Sem conclusões em um dos períodos." />
        )}
      </div>
      {result.categories.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-xs">
            <caption className="mb-2 text-left text-xs font-medium text-muted">Distribuição por categoria (PRs registrados)</caption>
            <thead className="text-faint">
              <tr className="border-b border-border text-left">
                <th className="py-1.5 font-medium">Categoria</th>
                <th className="py-1.5 text-right font-medium">Período atual</th>
                <th className="py-1.5 text-right font-medium">Comparação</th>
                <th className="py-1.5 text-right font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody>
              {result.categories.map((c) => (
                <tr key={c.name} className="border-b border-border/60 last:border-0">
                  <td className="py-1.5 text-text">{c.name}</td>
                  <td className="py-1.5 text-right text-text">{formatNumber(c.current)}</td>
                  <td className="py-1.5 text-right text-muted">{formatNumber(c.previous)}</td>
                  <td className={cn("py-1.5 text-right", c.delta > 0 ? "text-warning" : c.delta < 0 ? "text-info" : "text-faint")}>
                    {c.delta === 0 ? "=" : `${c.delta > 0 ? "+" : "−"}${formatNumber(Math.abs(c.delta))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CompareCard({
  label,
  value,
  meaning,
  format = formatNumber,
}: {
  label: string;
  value: Comparison;
  meaning: TrendMeaning;
  format?: (v: number) => string;
}) {
  return (
    <div className="rounded-lg border border-border bg-bg/40 px-3.5 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold">{format(value.current)}</p>
      <ComparisonLine view={describeComparison(value, meaning, format)} className="mt-1" />
    </div>
  );
}

function PointsCard({ label, points }: { label: string; points: NonNullable<ComparisonResult["onTimePoints"]> }) {
  const Arrow = points.delta > 0 ? ArrowUpRight : points.delta < 0 ? ArrowDownRight : Minus;
  const tone = points.delta > 0 ? "text-success" : points.delta < 0 ? "text-danger" : "text-muted";
  const pp = Math.abs(points.delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <div className="rounded-lg border border-border bg-bg/40 px-3.5 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold">{formatPercent(points.current)}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
        <span className={cn("inline-flex items-center gap-0.5 font-semibold", tone)}>
          <Arrow className="size-3.5" strokeWidth={2.2} aria-hidden />
          {points.delta === 0 ? "0 p.p." : `${points.delta > 0 ? "+" : "−"}${pp} p.p.`}
        </span>
        <span className="text-faint">vs. anterior (antes: {formatPercent(points.previous)})</span>
      </p>
    </div>
  );
}

function NoCompare({ label, reason }: { label: string; reason: string }) {
  return (
    <div className="rounded-lg border border-border bg-bg/40 px-3.5 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-faint">—</p>
      <p className="mt-1 text-xs text-faint">{reason}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function Metric({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-4" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-lg leading-tight font-semibold">{value}</span>
        <span className="line-clamp-2 block text-[11px] leading-snug text-muted">{label}</span>
        {hint && (
          <span className="block truncate text-[10px] text-faint" title={hint}>
            {hint}
          </span>
        )}
      </span>
    </div>
  );
}

function Card({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="size-4 text-gold" aria-hidden />
            {title}
          </h3>
          {subtitle && <p className="mt-0.5 text-[11px] text-faint">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
      <BarChart3 className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
      <p className="mt-3 text-sm text-muted">{text}</p>
    </div>
  );
}
