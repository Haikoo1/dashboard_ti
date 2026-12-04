// Resumo discreto dos toners no Dashboard. Só para a equipe de TI e quando houver
// suprimentos; mostra a situação atual, independente do período.
import { ArrowRight, Droplet } from "lucide-react";
import Link from "next/link";
import { db } from "@/lib/db";
import { formatNumber } from "@/modules/dashboard/domain/format";
import { DEFAULT_PERIOD_DAYS } from "../domain/overview";
import { getSupplyOverview } from "../queries/overview";
import { getSuppliesAccess } from "./supplies-access";

export async function SuppliesDashboardCard({ now }: { now: Date }) {
  const access = await getSuppliesAccess();
  if (!access.allowed) return null;
  const { total, counts, alerts } = await getSupplyOverview(db, now, DEFAULT_PERIOD_DAYS);
  if (total === 0) return null;
  const parts = [
    `${formatNumber(counts.units)} ${counts.units === 1 ? "unidade" : "unidades"} em estoque`,
    `${formatNumber(counts.zero)} sem estoque`,
    `${formatNumber(counts.low)} abaixo do mínimo`,
  ];
  return (
    <Link href="/toners" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border bg-surface px-4 py-3 text-xs transition-colors hover:border-gold-line">
      <Droplet className="size-4 text-gold" aria-hidden />
      <span className="font-semibold text-text">Toners agora</span>
      <span className="text-muted">{parts.join(" · ")}</span>
      <span className={alerts.length > 0 ? "text-warning" : "text-faint"}>
        {alerts.length === 0 ? "nenhum alerta" : `${formatNumber(alerts.length)} ${alerts.length === 1 ? "alerta" : "alertas"}`}
      </span>
      <ArrowRight className="ml-auto size-3.5 text-gold" aria-hidden />
    </Link>
  );
}
