import { cn } from "@/lib/cn";
import { STOCK_SITUATION_LABEL, type StockSituation } from "../domain/stock";

const TONE: Record<StockSituation, string> = {
  DISPONIVEL: "border-success/30 bg-success/10 text-success",
  BAIXO: "border-warning/30 bg-warning/10 text-warning",
  SEM_ESTOQUE: "border-danger/30 bg-danger/10 text-danger",
  INATIVO: "border-border-strong bg-surface-2 text-faint",
};

export function SituationBadge({ situation }: { situation: StockSituation }) {
  return <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", TONE[situation])}>{STOCK_SITUATION_LABEL[situation]}</span>;
}
