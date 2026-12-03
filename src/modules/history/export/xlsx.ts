// Relatório → planilha Excel (.xlsx), com exceljs.
// Primeira planilha: identificação (relatório, geração, período, filtros) e os
// indicadores. Cada tabela vira uma planilha com cabeçalho fixo e filtro
// automático. Datas são datas de verdade (no horário de Brasília), números são
// números: dá para filtrar, ordenar e calcular no Excel.
import ExcelJS from "exceljs";
import { zonedWallClock } from "@/lib/time-zone";
import type { CellValue, ColumnType, Report, TableSection } from "./report";

const GOLD = "FFC98500";
const HEADER_FILL = "FF1E1E24";

const NUM_FMT: Partial<Record<ColumnType, string>> = {
  integer: "#,##0",
  decimal: "#,##0.00",
  hours: "#,##0.0",
  percent: "0.0%",
  datetime: "dd/mm/yyyy hh:mm",
  date: "dd/mm/yyyy",
};

export async function reportToXlsx(report: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de TI";
  wb.created = report.generatedAt;

  // Identificação + indicadores (seções chave/valor e textos).
  const info = wb.addWorksheet("Identificação");
  info.columns = [{ width: 34 }, { width: 70 }];
  const title = info.addRow([report.title]);
  title.font = { bold: true, size: 14, color: { argb: GOLD } };
  info.addRow([]);
  const meta: [string, CellValue][] = [
    ["Gerado em", report.generatedAt],
    ["Gerado por", report.generatedBy],
    ...(report.period ? ([["Período consultado", report.period]] as [string, CellValue][]) : []),
  ];
  for (const [label, value] of meta) addKeyValue(info, label, value, value instanceof Date ? "datetime" : "text");
  if (report.filters.length > 0) {
    info.addRow([]);
    info.addRow(["Filtros aplicados"]).font = { bold: true };
    for (const f of report.filters) addKeyValue(info, f.label, f.value, "text");
  }
  for (const section of report.sections) {
    if (section.kind === "keyvalue") {
      info.addRow([]);
      info.addRow([section.title]).font = { bold: true };
      for (const item of section.items) addKeyValue(info, item.label, item.value, item.type ?? "text");
    } else if (section.kind === "text") {
      info.addRow([]);
      info.addRow([section.title]).font = { bold: true };
      for (const p of section.paragraphs) {
        const row = info.addRow(["", p]);
        row.getCell(2).alignment = { wrapText: true, vertical: "top" };
      }
    }
  }

  // Uma planilha por tabela.
  const used = new Set<string>(["Identificação"]);
  for (const section of report.sections) {
    if (section.kind === "table") addTableSheet(wb, section, used);
  }

  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}

function addKeyValue(ws: ExcelJS.Worksheet, label: string, value: CellValue, type: ColumnType) {
  const row = ws.addRow([label, toCell(value, type)]);
  row.getCell(1).font = { color: { argb: "FF6B6B74" } };
  const fmt = NUM_FMT[type];
  if (fmt) row.getCell(2).numFmt = fmt;
  row.getCell(2).alignment = { horizontal: "left", wrapText: true };
}

function addTableSheet(wb: ExcelJS.Workbook, section: TableSection, used: Set<string>) {
  const ws = wb.addWorksheet(sheetName(section.title, used), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = section.columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? defaultWidth(c.type),
    style: NUM_FMT[c.type] ? { numFmt: NUM_FMT[c.type] } : undefined,
  }));
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  header.alignment = { vertical: "middle" };
  header.height = 20;

  for (const r of section.rows) {
    const values: Record<string, unknown> = {};
    for (const c of section.columns) values[c.key] = toCell(r[c.key] ?? null, c.type);
    ws.addRow(values);
  }
  if (section.rows.length > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: section.columns.length } };
  }
  if (section.note) {
    ws.addRow([]);
    ws.addRow([section.note]).font = { italic: true, color: { argb: "FF6B6B74" } };
  }
}

/** Valor da célula: datas no horário de Brasília; percentuais como fração (formato %). */
function toCell(value: CellValue, type: ColumnType): ExcelJS.CellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return zonedWallClock(value);
  if (type === "percent" && typeof value === "number") return value / 100;
  return value;
}

function defaultWidth(type: ColumnType): number {
  return type === "datetime" ? 17 : type === "date" ? 12 : type === "text" ? 24 : 12;
}

/** Nome de planilha válido no Excel: até 31 caracteres, sem []:*?/\ e sem repetir. */
function sheetName(title: string, used: Set<string>): string {
  const base = title.replace(/[[\]:*?/\\]/g, " ").slice(0, 31).trim() || "Dados";
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base.slice(0, 28)} ${i}`;
  used.add(name);
  return name;
}
