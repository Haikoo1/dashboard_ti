"use client";

// Gráficos da área de estatísticas do Histórico (Recharts, já instalado).
// Recebem os dados prontos do servidor; aqui só desenham e mostram as dicas.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { formatDuration, formatNumber, formatPercent } from "@/modules/dashboard/domain/format";
import { formatMonth } from "../domain/recurrence";
import { STATS_COLOR } from "./stats-colors";

const STATS_LABEL = { registered: "Registrados", concluded: "Concluídos", cancelled: "Cancelados", reopened: "Reabertos" } as const;

const AXIS_TICK = { fill: "var(--text-faint)", fontSize: 11 };
const GRID = <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />;

export type MonthlyPoint = { month: string; registered: number; concluded: number; cancelled: number; reopened: number; onTimePercent: number | null };

/** Volume por mês: registrados, concluídos, cancelados e reaberturas. */
export function MonthlyVolumeChart({ points }: { points: MonthlyPoint[] }) {
  const data = points.map((p) => ({ ...p, tick: formatMonth(p.month) }));
  return (
    <div className="h-64 w-full sm:h-72" role="img" aria-label="Volume de PRs por mês: registrados, concluídos, cancelados e reabertos">
      <BarChart responsive style={{ width: "100%", height: "100%" }} data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barGap={1} barCategoryGap="18%">
        {GRID}
        <XAxis dataKey="tick" tickLine={false} axisLine={{ stroke: "var(--border-strong)" }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={10} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={44} />
        <Tooltip cursor={{ fill: "rgb(255 255 255 / 0.035)" }} content={MonthlyTooltip} isAnimationActive={false} />
        {(["registered", "concluded", "cancelled", "reopened"] as const).map((key) => (
          <Bar key={key} dataKey={key} name={STATS_LABEL[key]} fill={STATS_COLOR[key]} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
        ))}
      </BarChart>
    </div>
  );
}

function MonthlyTooltip({ active, payload }: TooltipContentProps) {
  const p = payload?.[0]?.payload as (MonthlyPoint & { tick: string }) | undefined;
  if (!active || !p) return null;
  return (
    <TooltipBox title={p.tick}>
      {(["registered", "concluded", "cancelled", "reopened"] as const).map((key) => (
        <TooltipRow key={key} color={STATS_COLOR[key]} label={STATS_LABEL[key]} value={formatNumber(p[key])} />
      ))}
    </TooltipBox>
  );
}

/** Evolução do cumprimento do SLA (% das conclusões dentro do prazo), mês a mês. */
export function SlaTrendChart({ points }: { points: MonthlyPoint[] }) {
  const data = points.map((p) => ({ ...p, tick: formatMonth(p.month) }));
  return (
    <div className="h-56 w-full" role="img" aria-label="Percentual de conclusões dentro do prazo, por mês">
      <LineChart responsive style={{ width: "100%", height: "100%" }} data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        {GRID}
        <XAxis dataKey="tick" tickLine={false} axisLine={{ stroke: "var(--border-strong)" }} tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={10} tickMargin={8} />
        <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} tick={AXIS_TICK} width={44} />
        <Tooltip content={SlaTooltip} isAnimationActive={false} />
        <Line type="monotone" dataKey="onTimePercent" stroke={STATS_COLOR.sla} strokeWidth={2} dot={{ r: 3, fill: STATS_COLOR.sla }} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </div>
  );
}

function SlaTooltip({ active, payload }: TooltipContentProps) {
  const p = payload?.[0]?.payload as (MonthlyPoint & { tick: string }) | undefined;
  if (!active || !p) return null;
  return (
    <TooltipBox title={p.tick}>
      <TooltipRow color={STATS_COLOR.sla} label="Dentro do prazo" value={p.onTimePercent === null ? "sem conclusões" : formatPercent(p.onTimePercent)} />
      <TooltipRow color={STATS_COLOR.concluded} label="Conclusões" value={formatNumber(p.concluded)} />
    </TooltipBox>
  );
}

export type BarItem = { name: string; value: number; color?: string; detail?: string };

/**
 * Barras horizontais (distribuições e tempos). "format" define como o valor
 * aparece na dica: quantidade (padrão) ou duração.
 */
export function HorizontalBarChart({
  items,
  label,
  format = "count",
  color = STATS_COLOR.registered,
}: {
  items: BarItem[];
  label: string;
  format?: "count" | "duration";
  color?: string;
}) {
  const height = Math.max(120, items.length * 30 + 24);
  const fmt = (v: number) => (format === "duration" ? formatDuration(v) : formatNumber(v));
  return (
    <div className="w-full" style={{ height }} role="img" aria-label={label}>
      <BarChart responsive layout="vertical" style={{ width: "100%", height: "100%" }} data={items} margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke="var(--border)" strokeWidth={1} />
        <XAxis type="number" tickLine={false} axisLine={false} tick={AXIS_TICK} tickFormatter={(v: number) => (format === "duration" ? `${Math.round(v / 60)}h` : String(v))} allowDecimals={false} />
        <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} tick={{ ...AXIS_TICK, fill: "var(--text-muted)" }} width={104} />
        <Tooltip
          cursor={{ fill: "rgb(255 255 255 / 0.035)" }}
          isAnimationActive={false}
          content={({ active, payload }: TooltipContentProps) => {
            const item = payload?.[0]?.payload as BarItem | undefined;
            if (!active || !item) return null;
            return (
              <TooltipBox title={item.name}>
                <TooltipRow color={item.color ?? color} label={format === "duration" ? "Tempo médio" : "PRs"} value={fmt(item.value)} />
                {item.detail && <p className="mt-1 text-[11px] text-faint">{item.detail}</p>}
              </TooltipBox>
            );
          }}
        />
        <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={18} isAnimationActive={false}>
          {items.map((item) => (
            <Cell key={item.name} fill={item.color ?? color} />
          ))}
        </Bar>
      </BarChart>
    </div>
  );
}

function TooltipBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-44 rounded-lg border border-border-strong bg-surface-2 px-3 py-2.5 text-xs shadow-xl shadow-black/40">
      <p className="font-semibold text-text">{title}</p>
      <dl className="mt-2 space-y-1">{children}</dl>
    </div>
  );
}

function TooltipRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      <dt className="text-muted">{label}</dt>
      <dd className="ml-auto font-semibold text-text">{value}</dd>
    </div>
  );
}

/** Legenda das séries do volume mensal. */
export function MonthlyLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
      {(["registered", "concluded", "cancelled", "reopened"] as const).map((key) => (
        <li key={key} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: STATS_COLOR[key] }} aria-hidden />
          {STATS_LABEL[key]}
        </li>
      ))}
    </ul>
  );
}
