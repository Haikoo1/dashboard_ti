// Visão geral do módulo: situação atual, distribuição e quem precisa de atenção.
import { Building2, CircleCheck, Factory, Printer, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { SERIES_COLOR } from "@/modules/dashboard/components/chart-colors";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard, SectionEmpty, SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { formatNumber, formatPercent } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { RECENT_DAYS, RECENT_THRESHOLD, type Group } from "../domain/overview";
import { canRegisterPrinters } from "../domain/rules";
import { getPrinterOverview } from "../queries/overview";
import { PrinterStatusBadge } from "./printer-status-badge";
import { PrintersAccessDenied, getPrintersAccess } from "./printers-access";

/** Barras por grupo; além disto, os menores são somados em "Outros". */
const MAX_BARS = 10;

export async function PrintersOverview() {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getPrintersAccess();
  if (!access.allowed) return <PrintersAccessDenied viewer={access.viewer} />;
  const data = await getPrinterOverview(db, new Date());

  if (data.total === 0) {
    return (
      <section className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
        <Printer className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
        <h3 className="mt-3 text-sm font-semibold">Nenhuma impressora cadastrada</h3>
        <p className="mt-1 text-xs text-faint">Os indicadores aparecem quando houver equipamentos neste banco.</p>
        {canRegisterPrinters(access.viewer.role) && (
          <Link href="/impressoras/nova" className="mt-4 inline-block rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
            Cadastrar impressora
          </Link>
        )}
      </section>
    );
  }

  const tiles: { label: string; value: number; href?: string; status?: PrinterStatus; hint?: string }[] = [
    { label: "Cadastradas", value: data.total, href: "/impressoras/lista" },
    { label: "Ativas", value: data.byStatus.ATIVA, href: "/impressoras/lista?status=ATIVA", status: "ATIVA" },
    { label: "Em manutenção", value: data.byStatus.MANUTENCAO, href: "/impressoras/lista?status=MANUTENCAO", status: "MANUTENCAO" },
    { label: "Indisponíveis", value: data.byStatus.INDISPONIVEL, href: "/impressoras/lista?status=INDISPONIVEL", status: "INDISPONIVEL" },
    { label: "Inativas", value: data.byStatus.INATIVA, href: "/impressoras/lista?status=INATIVA", status: "INATIVA" },
    { label: "Com chamados", value: data.withTickets, hint: `${formatNumber(data.withOpenTickets)} com PR em atendimento` },
  ];

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => {
          const box = "flex h-full flex-col rounded-xl border border-border bg-surface p-4";
          const body = (
            <>
              <span className="text-[11px] font-medium text-faint">{t.label}</span>
              <span className="mt-1 text-2xl font-semibold text-text">{formatNumber(t.value)}</span>
              <span className="mt-1.5 min-h-5 text-[11px] text-faint">{t.status ? <PrinterStatusBadge status={t.status} /> : t.hint}</span>
            </>
          );
          return (
            <li key={t.label}>
              {t.href ? (
                <Link href={t.href} className={cn(box, "transition-colors hover:border-gold-line")}>
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      <SectionCard
        id="atencao-titulo"
        title={`Precisam de atenção (${formatNumber(data.attention.length)})`}
        subtitle={`Em manutenção ou indisponível, com PR atrasado ou crítico, ou com ${RECENT_THRESHOLD} ou mais PRs em ${RECENT_DAYS} dias. Inativas não entram.`}
      >
        {data.attention.length === 0 ? (
          <SectionEmpty icon={<CircleCheck className="size-7" strokeWidth={1.6} />} title="Nenhuma impressora precisa de atenção" />
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {data.attention.map((p) => (
              <li key={p.id}>
                <Link href={`/impressoras/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md px-1.5 py-2.5 hover:bg-surface-2">
                  <span className="text-xs font-semibold text-text">{p.name}</span>
                  <PrinterStatusBadge status={p.status} />
                  <span className="text-[11px] text-faint">{p.sectorName}</span>
                  <span className="flex w-full items-start gap-1.5 text-[11px] text-muted sm:ml-auto sm:w-auto">
                    <TriangleAlert className="mt-0.5 size-3 shrink-0 text-warning" aria-hidden />
                    {p.reasons.join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Distribution id="por-setor" title="Por setor" icon={Building2} groups={data.bySector} total={data.total} param="setor" />
        <Distribution id="por-fabricante" title="Por fabricante" icon={Factory} groups={data.byManufacturer} total={data.total} param="fabricante" />
        <Distribution id="por-modelo" title="Por modelo" icon={Printer} groups={data.byModel} total={data.total} param="modelo" />
      </div>
    </div>
  );
}

type DistributionProps = { id: string; title: string; icon: LucideIcon; groups: Group[]; total: number; param: string };

function Distribution({ id, title, icon: Icon, groups, total, param }: DistributionProps) {
  const shown = groups.length > MAX_BARS ? groups.slice(0, MAX_BARS - 1) : groups;
  const rest = groups.slice(shown.length);
  const rows: { key: string; name: string; count: number; href?: string }[] = shown.map((g) => ({
    key: String(g.id),
    name: g.name,
    count: g.count,
    href: `/impressoras/lista?${param}=${g.id}`,
  }));
  if (rest.length > 0) rows.push({ key: "outros", name: `Outros (${rest.length})`, count: rest.reduce((sum, g) => sum + g.count, 0) });
  const max = Math.max(...rows.map((r) => r.count));

  return (
    <SectionCard
      id={id}
      title={title}
      subtitle="Todas as cadastradas, inclusive inativas"
      actions={<Icon className="size-4 text-gold" aria-hidden />}
    >
      <ol className="space-y-1.5">
        {rows.map((r) => {
          const body = (
            <>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate font-medium text-text">{r.name}</span>
                <span className="shrink-0 text-muted">
                  <span className="font-semibold text-text">{formatNumber(r.count)}</span>
                  <span className="text-faint"> · {formatPercent((r.count / total) * 100)}</span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: SERIES_COLOR.opened }} />
              </div>
            </>
          );
          const box = "block rounded-md px-1.5 py-1.5";
          return (
            <li key={r.key}>
              {r.href ? (
                <Link href={r.href} title={`Ver na lista: ${r.name}`} className={cn(box, "hover:bg-surface-2")}>
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}

export function PrintersOverviewSkeleton() {
  return (
    <div className="space-y-4">
      <SectionSkeleton rows={2} />
      <SectionSkeleton rows={5} />
    </div>
  );
}
