import { toIsoDate } from "@/modules/dashboard/domain/format";

// Modelo neutro de relatório: cada relatório do Histórico é montado UMA vez
// nesta estrutura e depois convertido para Excel (xlsx.ts) ou PDF (pdf.tsx).

/** Tipo de cada coluna: define o formato no Excel (data, número...) e o texto no PDF. */
export type ColumnType = "text" | "integer" | "decimal" | "datetime" | "date" | "hours" | "percent";

export type ReportColumn = {
  key: string;
  header: string;
  type: ColumnType;
  /** Largura relativa (Excel: caracteres; PDF: proporção). */
  width?: number;
};

export type CellValue = string | number | Date | null;

export type TableSection = {
  kind: "table";
  title: string;
  columns: ReportColumn[];
  rows: Record<string, CellValue>[];
  /** Observação abaixo da tabela (ex.: limite de linhas atingido). */
  note?: string;
};

export type KeyValueSection = {
  kind: "keyvalue";
  title: string;
  items: { label: string; value: CellValue; type?: ColumnType }[];
};

export type TextSection = { kind: "text"; title: string; paragraphs: string[] };

export type ReportSection = TableSection | KeyValueSection | TextSection;

export type Report = {
  /** Identificação do relatório (título). */
  title: string;
  /** Nome base do arquivo, sem extensão (ex.: "historico-prs"). */
  fileName: string;
  generatedAt: Date;
  generatedBy: string;
  /** Período consultado, quando houver. */
  period?: string;
  /** Filtros aplicados, já em texto. */
  filters: { label: string; value: string }[];
  sections: ReportSection[];
};

/** Horas com uma casa decimal (minutos → horas), ou null. */
export function toHours(minutes: number | null): number | null {
  return minutes === null ? null : Math.round((minutes / 60) * 10) / 10;
}

/** Nome de arquivo seguro: só letras, números, hífen e ponto. */
export function safeFileName(base: string, generatedAt: Date): string {
  const stamp = toIsoDate(generatedAt); // data no fuso do sistema
  const clean = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${clean || "relatorio"}-${stamp}`;
}
