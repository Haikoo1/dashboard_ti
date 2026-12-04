// Visão geral do módulo: situação atual, alertas, entradas x consumo e para onde foi o consumo.
import { Building2, CircleCheck, Droplet, Printer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { SERIES_COLOR } from "@/modules/dashboard/components/chart-colors";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard, SectionEmpty, SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { formatMonth } from "@/modules/history/domain/recurrence";
import { ALERT_LABEL, BASE_DAYS, CONSUMPTION_DAYS, CONSUMPTION_FACTOR, CONSUMPTION_MIN_UNITS, FREQUENT_MOVEMENTS } from "../domain/alerts";
import { MOVEMENT_LABEL } from "../domain/movements";
import { PERIOD_DAYS, parsePeriodDays } from "../domain/overview";
import { canRegisterSupplies } from "../domain/rules";
import { getSupplyOverview, type Ranked } from "../queries/overview";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";
import { SupplyMonthlyChart } from "./supplies-chart";
import { SUPPLY_SERIES } from "./supply-series";

const MAX_ROWS = 8;

export async function SuppliesOverview({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;
  const data = await getSupplyOverview(db, new Date(), parsePeriodDays(searchParams.periodo));

  if (data.total === 0) {
    return (
      <section className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
        <Droplet className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
        <h3 className="mt-3 text-sm font-semibold">Nenhum suprimento cadastrado</h3>
        <p className="mt-1 text-xs text-faint">Os indicadores aparecem quando houver suprimentos neste banco.</p>
        {canRegisterSupplies(access.viewer.role) && (
          <Link href="/toners/modelos/novo" className="mt-4 inline-block rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
            Cadastrar suprimento
          </Link>
        )}
      </section>
    );
  }

  const { counts, period } = data;
  const tiles = [
    { label: "Modelos ativos", value: counts.active, href: "/toners/modelos" },
    { label: "Unidades em estoque", value: counts.units, href: "/toners/estoque" },
    { label: "Sem estoque", value: counts.zero, href: "/toners/estoque?situacao=sem", warn: counts.zero > 0 },
    { label: "Abaixo do mínimo", value: counts.low, href: "/toners/estoque?situacao=baixo", warn: counts.low > 0 },
    { label: `Consumo em ${CONSUMPTION_DAYS} dias`, value: counts.consumed30, href: "/toners/instalacoes" },
    { label: `Instalações em ${CONSUMPTION_DAYS} dias`, value: counts.installations30, href: "/toners/instalacoes" },
  ];
  const hasMonthly = data.monthly.some((m) => m.entries > 0 || m.consumed > 0);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className="flex h-full flex-col rounded-xl border border-border bg-surface p-4 transition-colors hover:border-gold-line">
              <span className="text-[11px] font-medium text-faint">{t.label}</span>
              <span className={cn("mt-1 text-2xl font-semibold", t.warn ? "text-warning" : "text-text")}>{formatNumber(t.value)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <SectionCard
        id="alertas-titulo"
        title={`Alertas (${formatNumber(data.alerts.length)})`}
        subtitle={`Consumo elevado: ${CONSUMPTION_DAYS} dias acima de ${CONSUMPTION_FACTOR.toLocaleString("pt-BR")} vez a média dos ${BASE_DAYS} anteriores, com ${CONSUMPTION_MIN_UNITS} unidades ou mais. Movimentação frequente: ${FREQUENT_MOVEMENTS} ou mais em ${CONSUMPTION_DAYS} dias.`}
      >
        {data.alerts.length === 0 ? (
          <SectionEmpty icon={<CircleCheck className="size-7" strokeWidth={1.6} />} title="Nenhum alerta no momento" />
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {data.alerts.map((a) => (
              <li key={`${a.supplyId}-${a.kind}`}>
                <Link href={`/toners/modelos/${a.supplyId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1.5 py-2.5 text-xs hover:bg-surface-2">
                  <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden />
                  <span className="font-semibold text-text">{a.supply}</span>
                  <span className="text-warning">{ALERT_LABEL[a.kind]}</span>
                  <span className="w-full text-[11px] text-muted sm:ml-auto sm:w-auto">{a.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard id="mensal-titulo" title="Entradas e consumo por mês" subtitle="Últimos 12 meses, em unidades. Consumo é o que foi instalado, menos o que voltou ao estoque.">
        {!hasMonthly ? (
          <SectionEmpty icon={<Droplet className="size-7" strokeWidth={1.6} />} title="Nenhuma entrada ou instalação nos últimos 12 meses" />
        ) : (
          <>
            <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
              {SUPPLY_SERIES.map((s) => (
                <li key={s.key} className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </li>
              ))}
            </ul>
            <SupplyMonthlyChart points={data.monthly} />
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-muted hover:text-text">Ver em tabela</summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-[11px] text-faint">
                    <tr>
                      <th className="py-1.5 pr-3 font-medium">Mês</th>
                      <th className="py-1.5 pr-3 text-right font-medium">Entradas</th>
                      <th className="py-1.5 text-right font-medium">Consumo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.monthly.map((m) => (
                      <tr key={m.month}>
                        <td className="py-1.5 pr-3">{formatMonth(m.month)}</td>
                        <td className="py-1.5 pr-3 text-right">{formatNumber(m.entries)}</td>
                        <td className="py-1.5 text-right">{formatNumber(m.consumed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </SectionCard>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">
          Consumo no período: {formatNumber(period.consumed)} {period.consumed === 1 ? "unidade" : "unidades"}
        </h3>
        <nav aria-label="Período da análise" className="flex gap-1">
          {PERIOD_DAYS.map((d) => (
            <Link
              key={d}
              href={`/toners?periodo=${d}`}
              scroll={false}
              aria-current={d === period.days ? "true" : undefined}
              className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium", d === period.days ? "border-gold-line bg-gold-soft text-gold" : "border-border text-muted hover:text-text")}
            >
              {d} dias
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Ranking id="por-suprimento" title="Por suprimento" icon={Droplet} rows={period.bySupply} href={(id) => `/toners/modelos/${id}`} />
        <Ranking id="consumo-setor" title="Por setor" icon={Building2} rows={period.bySector} />
        <Ranking id="consumo-impressora" title="Por impressora" icon={Printer} rows={period.byPrinter} href={(id) => `/impressoras/${id}?aba=suprimentos`} />
      </div>

      <SectionCard id="outras-saidas" title="Outras saídas no período" subtitle="Saíram do estoque, mas não contam como consumo.">
        {period.otherExits.length === 0 ? (
          <p className="text-xs text-faint">Nenhuma outra saída no período.</p>
        ) : (
          <ul className="divide-y divide-border text-xs">
            {period.otherExits.map((e) => (
              <li key={e.type} className="flex justify-between gap-3 py-2">
                <span className="text-muted">{MOVEMENT_LABEL[e.type]}</span>
                <span className="font-semibold text-text">{formatNumber(e.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function Ranking({ id, title, icon: Icon, rows, href }: { id: string; title: string; icon: typeof Droplet; rows: Ranked[]; href?: (id: number) => string }) {
  const shown = rows.slice(0, MAX_ROWS);
  const rest = rows.slice(MAX_ROWS);
  const max = Math.max(1, ...shown.map((r) => r.quantity));
  return (
    <SectionCard id={id} title={title} actions={<Icon className="size-4 text-gold" aria-hidden />}>
      {shown.length === 0 ? (
        <p className="text-xs text-faint">Sem consumo no período.</p>
      ) : (
        <ol className="space-y-1.5">
          {shown.map((r) => {
            const body = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="truncate font-medium text-text">{r.name}</span>
                  <span className="font-semibold text-text">{formatNumber(r.quantity)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${(r.quantity / max) * 100}%`, background: SERIES_COLOR.concluded }} />
                </div>
              </>
            );
            return (
              <li key={r.id}>
                {href ? (
                  <Link href={href(r.id)} className="block rounded-md px-1.5 py-1.5 hover:bg-surface-2">
                    {body}
                  </Link>
                ) : (
                  <div className="px-1.5 py-1.5">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {rest.length > 0 && (
        <p className="mt-2 px-1.5 text-[11px] text-faint">
          Mais {rest.length}, somando {formatNumber(rest.reduce((sum, r) => sum + r.quantity, 0))}.
        </p>
      )}
    </SectionCard>
  );
}

export function SuppliesOverviewSkeleton() {
  return (
    <div className="space-y-4">
      <SectionSkeleton rows={2} />
      <SectionSkeleton rows={6} />
    </div>
  );
}
