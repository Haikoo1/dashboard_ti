// Exportação do Histórico: escolhe o relatório pelo endereço e gera o arquivo.
// Os filtros chegam com os mesmos nomes das telas (busca, status, periodo...),
// e passam pelas mesmas validações delas.
import type { PrismaClient } from "@/generated/prisma/client";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import { parseHistoryFilters } from "../domain/filters";
import { parseRecurrenceFilters } from "../domain/recurrence-filters";
import { parseSolutionFilters } from "../domain/solutions";
import type { ExportFormat, ExportKind } from "../domain/export-links";
import { parseStatsFilters } from "../domain/stats-period";
import { buildListReport, buildRecurrenceReport, buildSolutionsReport, buildStatsReport, buildTicketReport } from "./builders";
import { reportToPdf } from "./pdf";
import { safeFileName, type Report } from "./report";
import { reportToXlsx } from "./xlsx";

export { EXPORT_FORMATS, EXPORT_KINDS, exportHref, type ExportFormat, type ExportKind } from "../domain/export-links";

type SearchParams = Record<string, string | string[] | undefined>;
type Viewer = { name: string; role: "ADMIN" | "TECNICO" | "SOLICITANTE" };

/** Monta o relatório pedido; null quando o PR do relatório individual não existe. */
export async function buildReport(db: PrismaClient, kind: ExportKind, params: SearchParams, viewer: Viewer, now: Date): Promise<Report | null> {
  switch (kind) {
    case "listagem":
      return buildListReport(db, parseHistoryFilters(params).filters, viewer, now);
    case "pr": {
      const raw = Array.isArray(params.numero) ? params.numero[0] : params.numero;
      const number = raw ? parseTicketNumber(raw) : null;
      return number ? buildTicketReport(db, number, viewer, now) : null;
    }
    case "solucoes":
      return buildSolutionsReport(db, parseSolutionFilters(params).filters, viewer, now);
    case "recorrentes":
      return buildRecurrenceReport(db, parseRecurrenceFilters(params).filters, viewer, now);
    case "estatisticas":
      return buildStatsReport(db, parseStatsFilters(params).filters, viewer, now);
  }
}

const CONTENT_TYPE: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/** Arquivo final: conteúdo, tipo e nome. */
export async function renderReport(report: Report, format: ExportFormat) {
  const body = format === "pdf" ? await reportToPdf(report) : await reportToXlsx(report);
  return { body, contentType: CONTENT_TYPE[format], fileName: `${safeFileName(report.fileName, report.generatedAt)}.${format}` };
}
