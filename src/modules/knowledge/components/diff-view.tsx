// Comparação entre dois textos de artigo: título, resumo e conteúdo (linha a linha).
import { diffLines, summarizeDiff, type DiffLine } from "../domain/diff";

export type Comparable = { title: string; summary: string; content: string };

const CONTEXT = 3;

export function DiffView({ before, after, beforeLabel, afterLabel }: { before: Comparable; after: Comparable; beforeLabel: string; afterLabel: string }) {
  const lines = diffLines(before.content, after.content);
  const summary = summarizeDiff(lines);
  const titleChanged = before.title !== after.title;
  const summaryChanged = before.summary !== after.summary;
  if (!titleChanged && !summaryChanged && !summary.changed) {
    return <p className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">Os dois textos são idênticos.</p>;
  }
  return (
    <div className="space-y-4">
      {titleChanged && <FieldChange label="Título" before={before.title} after={after.title} beforeLabel={beforeLabel} afterLabel={afterLabel} />}
      {summaryChanged && <FieldChange label="Resumo" before={before.summary} after={after.summary} beforeLabel={beforeLabel} afterLabel={afterLabel} />}
      {summary.changed && (
        <section aria-label="Alterações no conteúdo">
          <p className="mb-1.5 text-xs text-faint">
            Conteúdo: <span className="text-success">+{summary.added}</span> <span className="text-danger">−{summary.removed}</span> linhas ({beforeLabel} → {afterLabel})
          </p>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface-2 font-mono text-[12px] leading-relaxed">
            {collapse(lines).map((row, i) =>
              row.kind === "gap" ? (
                <p key={i} className="border-y border-border bg-surface px-3 py-1 text-center text-[11px] text-faint">
                  … {row.count} {row.count === 1 ? "linha igual" : "linhas iguais"}
                </p>
              ) : (
                <p
                  key={i}
                  className={
                    row.kind === "add"
                      ? "whitespace-pre-wrap bg-success/10 px-3 text-success"
                      : row.kind === "del"
                        ? "whitespace-pre-wrap bg-danger-soft px-3 text-danger"
                        : "whitespace-pre-wrap px-3 text-muted"
                  }
                >
                  <span aria-hidden className="mr-2 inline-block w-3 select-none opacity-70">
                    {row.kind === "add" ? "+" : row.kind === "del" ? "−" : ""}
                  </span>
                  <span className="sr-only">{row.kind === "add" ? "Adicionada: " : row.kind === "del" ? "Removida: " : ""}</span>
                  {row.text || " "}
                </p>
              ),
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function FieldChange({ label, before, after, beforeLabel, afterLabel }: { label: string; before: string; after: string; beforeLabel: string; afterLabel: string }) {
  return (
    <section aria-label={`${label} alterado`} className="rounded-lg border border-border bg-surface p-3 text-sm">
      <p className="mb-2 text-xs text-faint">{label} alterado</p>
      <p className="rounded bg-danger-soft px-2 py-1 text-danger">
        <span className="mr-2 text-[11px] opacity-70">{beforeLabel}</span>
        {before}
      </p>
      <p className="mt-1 rounded bg-success/10 px-2 py-1 text-success">
        <span className="mr-2 text-[11px] opacity-70">{afterLabel}</span>
        {after}
      </p>
    </section>
  );
}

type Row = DiffLine | { kind: "gap"; count: number };

/** Mantém só as linhas perto de uma alteração; o resto vira "N linhas iguais". */
function collapse(lines: DiffLine[]): Row[] {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((l) => l.kind !== "same"));
  const rows: Row[] = [];
  let hidden = 0;
  lines.forEach((line, i) => {
    if (near[i]) {
      if (hidden > 0) rows.push({ kind: "gap", count: hidden });
      hidden = 0;
      rows.push(line);
    } else hidden++;
  });
  if (hidden > 0) rows.push({ kind: "gap", count: hidden });
  return rows;
}
