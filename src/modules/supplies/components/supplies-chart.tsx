"use client";

// Entradas (compra e reposição) e consumo por mês. Recebe os dados prontos do servidor.
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { formatNumber } from "@/modules/dashboard/domain/format";
import { formatMonth } from "@/modules/history/domain/recurrence";
import { SUPPLY_SERIES } from "./supply-series";

const AXIS_TICK = { fill: "var(--text-faint)", fontSize: 11 };

export function SupplyMonthlyChart({ points }: { points: { month: string; entries: number; consumed: number }[] }) {
  const data = points.map((p) => ({ ...p, tick: formatMonth(p.month) }));
  return (
    <div className="h-64 w-full sm:h-72" role="img" aria-label="Unidades que entraram por compra ou reposição e unidades consumidas, por mês">
      <BarChart responsive style={{ width: "100%", height: "100%" }} data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
        <XAxis dataKey="tick" tickLine={false} axisLine={{ stroke: "var(--border-strong)" }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={10} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={44} />
        <Tooltip cursor={{ fill: "rgb(255 255 255 / 0.035)" }} content={ChartTooltip} isAnimationActive={false} />
        {SUPPLY_SERIES.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false} />
        ))}
      </BarChart>
    </div>
  );
}

function ChartTooltip({ active, payload }: TooltipContentProps) {
  const p = payload?.[0]?.payload as { tick: string; entries: number; consumed: number } | undefined;
  if (!active || !p) return null;
  return (
    <div className="min-w-40 rounded-lg border border-border-strong bg-surface-2 px-3 py-2.5 text-xs shadow-xl shadow-black/40">
      <p className="font-semibold text-text">{p.tick}</p>
      <dl className="mt-2 space-y-1">
        {SUPPLY_SERIES.map((s) => (
          <div key={s.key} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
            <dt className="text-muted">{s.label}</dt>
            <dd className="ml-auto font-semibold text-text">{formatNumber(p[s.key])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
