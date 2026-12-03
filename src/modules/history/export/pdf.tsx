// Relatório → PDF, com @react-pdf/renderer (gerado no servidor).
// Fundo branco (próprio para imprimir), detalhes em dourado, cabeçalho com a
// identificação, data de geração, período e filtros, e páginas numeradas.
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatDate, formatDateTime, formatNumber, formatPercent } from "@/modules/dashboard/domain/format";
import type { CellValue, ColumnType, KeyValueSection, Report, TableSection } from "./report";

/** Linhas por tabela no PDF; acima disso, a tabela é cortada e o Excel é indicado. */
export const PDF_MAX_ROWS = 500;

const GOLD = "#a86f00";
const TEXT = "#1d1d22";
const MUTED = "#5f5f6b";
const LINE = "#dcdce2";

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 42, paddingHorizontal: 32, fontSize: 8, fontFamily: "Helvetica", color: TEXT },
  header: { borderBottomWidth: 2, borderBottomColor: GOLD, paddingBottom: 8, marginBottom: 10 },
  brand: { fontSize: 7, color: GOLD, letterSpacing: 1, textTransform: "uppercase" },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 3 },
  meta: { flexDirection: "row", flexWrap: "wrap", marginTop: 5, color: MUTED },
  metaItem: { marginRight: 14 },
  filters: { marginTop: 4, color: MUTED },
  sectionTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: GOLD, marginTop: 12, marginBottom: 5 },
  kvGrid: { flexDirection: "row", flexWrap: "wrap" },
  kvItem: { width: "25%", paddingRight: 8, marginBottom: 6 },
  kvLabel: { color: MUTED, fontSize: 7 },
  kvValue: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 1 },
  paragraph: { marginBottom: 3, lineHeight: 1.35 },
  tableHeader: { flexDirection: "row", backgroundColor: "#f3eee2", borderBottomWidth: 1, borderBottomColor: GOLD },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE },
  rowAlt: { backgroundColor: "#fafafb" },
  th: { paddingVertical: 4, paddingHorizontal: 3, fontFamily: "Helvetica-Bold", fontSize: 7 },
  td: { paddingVertical: 3, paddingHorizontal: 3, fontSize: 7 },
  note: { marginTop: 4, color: MUTED, fontStyle: "italic", fontSize: 7 },
  footer: { position: "absolute", bottom: 18, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", color: MUTED, fontSize: 7 },
});

export async function reportToPdf(report: Report): Promise<Buffer> {
  return renderToBuffer(<ReportDocument report={report} />);
}

/** Linhas por página nas tabelas. Páginas pequenas deixam a montagem do PDF rápida. */
const ROWS_PER_PAGE = 28;

function ReportDocument({ report }: { report: Report }) {
  const wide = report.sections.some((sec) => sec.kind === "table" && sec.columns.length > 7);
  const pageProps = { size: "A4", orientation: wide ? "landscape" : "portrait", style: s.page } as const;
  const tables = report.sections.filter((sec): sec is TableSection => sec.kind === "table");
  return (
    <Document title={pdfText(report.title)} author="Gestão de TI" creator="Gestão de TI">
      {/* Primeira página: identificação, indicadores e textos. */}
      <Page {...pageProps} wrap>
        <View style={s.header}>
          <Text style={s.brand}>Gestão de TI · Histórico de PRs</Text>
          <Text style={s.title}>{pdfText(report.title)}</Text>
          <View style={s.meta}>
            <Text style={s.metaItem}>Gerado em {formatDateTime(report.generatedAt)}</Text>
            <Text style={s.metaItem}>por {pdfText(report.generatedBy)}</Text>
            {report.period && <Text style={s.metaItem}>Período: {pdfText(report.period)}</Text>}
          </View>
          <Text style={s.filters}>
            Filtros: {report.filters.length === 0 ? "nenhum" : report.filters.map((f) => `${f.label}: ${f.value}`).map(pdfText).join(" · ")}
          </Text>
        </View>
        {report.sections.map((section, i) =>
          section.kind === "keyvalue" ? (
            <KeyValues key={i} section={section} />
          ) : section.kind === "text" ? (
            <View key={i} wrap={false}>
              <Text style={s.sectionTitle}>{pdfText(section.title)}</Text>
              {section.paragraphs.map((p, j) => (
                <Text key={j} style={s.paragraph}>
                  {pdfText(p)}
                </Text>
              ))}
            </View>
          ) : null,
        )}
        {tables.length > 0 && (
          <Text style={[s.note, { marginTop: 12 }]}>
            Tabelas nas páginas seguintes: {tables.map((t) => pdfText(t.title)).join(", ")}.
          </Text>
        )}
        <Footer title={report.title} />
      </Page>

      {/* Tabelas: blocos de linhas, uma página por bloco, cabeçalho repetido. */}
      {tables.flatMap((section, t) => {
        const rows = section.rows.slice(0, PDF_MAX_ROWS);
        const cut = section.rows.length - rows.length;
        const chunks: (typeof rows)[] = [];
        for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) chunks.push(rows.slice(i, i + ROWS_PER_PAGE));
        if (chunks.length === 0) chunks.push([]);
        return chunks.map((chunk, k) => (
          <Page key={`${t}-${k}`} {...pageProps} wrap>
            <Text style={s.brand}>{pdfText(report.title)}</Text>
            <Text style={s.sectionTitle}>
              {pdfText(section.title)}
              {chunks.length > 1 ? ` (${k + 1} de ${chunks.length})` : ""}
            </Text>
            <TableBlock section={section} rows={chunk} offset={k * ROWS_PER_PAGE} />
            {k === chunks.length - 1 && (cut > 0 || section.note) && (
              <Text style={s.note}>
                {[
                  cut > 0 ? `O PDF mostra as primeiras ${formatNumber(PDF_MAX_ROWS)} linhas; outras ${formatNumber(cut)} estão no arquivo Excel.` : null,
                  section.note ? pdfText(section.note) : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </Text>
            )}
            <Footer title={report.title} />
          </Page>
        ));
      })}
    </Document>
  );
}

function Footer({ title }: { title: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>{pdfText(title)}</Text>
      <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

function KeyValues({ section }: { section: KeyValueSection }) {
  return (
    <View wrap={false}>
      <Text style={s.sectionTitle}>{pdfText(section.title)}</Text>
      <View style={s.kvGrid}>
        {section.items.map((item) => (
          <View key={item.label} style={s.kvItem}>
            <Text style={s.kvLabel}>{pdfText(item.label)}</Text>
            <Text style={s.kvValue}>{formatValue(item.value, item.type ?? "text")}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function TableBlock({ section, rows, offset }: { section: TableSection; rows: TableSection["rows"]; offset: number }) {
  const total = section.columns.reduce((sum, c) => sum + (c.width ?? defaultWidth(c.type)), 0);
  const widthOf = (c: TableSection["columns"][number]) => `${((c.width ?? defaultWidth(c.type)) / total) * 100}%`;
  const right = (t: ColumnType) => t !== "text" && t !== "datetime" && t !== "date";
  return (
    <View>
      <View style={s.tableHeader}>
        {section.columns.map((c) => (
          <Text key={c.key} style={[s.th, { width: widthOf(c), textAlign: right(c.type) ? "right" : "left" }]}>
            {pdfText(c.header)}
          </Text>
        ))}
      </View>
      {rows.length === 0 && <Text style={[s.td, { color: MUTED }]}>Nenhum registro.</Text>}
      {rows.map((r, i) => (
        <View key={i} style={(offset + i) % 2 === 1 ? [s.row, s.rowAlt] : s.row}>
          {section.columns.map((c) => (
            <Text key={c.key} style={[s.td, { width: widthOf(c), textAlign: right(c.type) ? "right" : "left" }]}>
              {formatValue(r[c.key] ?? null, c.type)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function formatValue(value: CellValue, type: ColumnType): string {
  if (value === null || value === undefined || value === "") return "-";
  if (value instanceof Date) return type === "date" ? formatDate(value) : formatDateTime(value);
  if (typeof value === "number") {
    if (type === "percent") return formatPercent(value);
    // A unidade (h) já está no rótulo ou no cabeçalho da coluna.
    if (type === "hours") return value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    if (type === "decimal") return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    return formatNumber(value);
  }
  return pdfText(value);
}

function defaultWidth(type: ColumnType): number {
  return type === "text" ? 18 : type === "datetime" ? 13 : 9;
}

/**
 * Texto compatível com a fonte padrão do PDF (Helvetica, codificação WinAnsi):
 * acentos do português funcionam; símbolos fora dela viram equivalentes simples.
 */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const REPLACEMENTS: Record<string, string> = { "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "✓": "v", "✗": "x" };
export function pdfText(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0)!;
    if (REPLACEMENTS[ch]) out += REPLACEMENTS[ch];
    else if (code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || WIN_ANSI_EXTRA.includes(ch)) out += ch;
    else out += "?";
  }
  return out;
}
