import type { PrinterStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { PRINTER_STATUS_LABEL } from "../domain/rules";

const STYLE: Record<PrinterStatus, [box: string, dot: string]> = {
  ATIVA: ["bg-success/10 text-success", "bg-success"],
  MANUTENCAO: ["bg-warning/10 text-warning", "bg-warning"],
  INDISPONIVEL: ["bg-danger-soft text-danger", "bg-danger"],
  INATIVA: ["bg-surface-3 text-faint", "bg-faint"],
};

export function PrinterStatusBadge({ status }: { status: PrinterStatus }) {
  const [box, dot] = STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", box)}>
      <span className={cn("size-1.5 rounded-full", dot)} aria-hidden />
      {PRINTER_STATUS_LABEL[status]}
    </span>
  );
}
