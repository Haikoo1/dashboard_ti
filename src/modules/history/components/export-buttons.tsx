// Botões "Excel" e "PDF" das telas do Histórico. Baixam o relatório com os
// mesmos filtros da página (ver /historico/exportar/[relatorio]).
import { FileSpreadsheet, FileText } from "lucide-react";
import { cn } from "@/lib/cn";
import { exportHref, type ExportKind } from "../domain/export-links";

const button =
  "inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-gold-line hover:text-text";

export function ExportButtons({ kind, query, label = "Exportar", className }: { kind: ExportKind; query: string; label?: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label={label}>
      <span className="text-[10px] font-medium tracking-wide text-faint uppercase">{label}</span>
      {/* <a> comum (e não Link): é um arquivo, não uma página. */}
      <a href={exportHref(kind, "xlsx", query)} download className={button}>
        <FileSpreadsheet className="size-3.5 text-success" aria-hidden />
        Excel
      </a>
      <a href={exportHref(kind, "pdf", query)} download className={button}>
        <FileText className="size-3.5 text-danger" aria-hidden />
        PDF
      </a>
    </div>
  );
}
