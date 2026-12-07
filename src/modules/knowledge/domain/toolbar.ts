// Formatação do editor (Markdown em texto simples). Funções puras: recebem o texto e a seleção
// e devolvem o texto novo e a seleção que deve ficar marcada.
export type FormatKind = "bold" | "italic" | "heading" | "list" | "numbered" | "quote" | "code" | "codeblock" | "link" | "table";

export type EditResult = { value: string; start: number; end: number };

function wrap(value: string, start: number, end: number, before: string, after: string, placeholder: string): EditResult {
  const selected = value.slice(start, end) || placeholder;
  const next = value.slice(0, start) + before + selected + after + value.slice(end);
  return { value: next, start: start + before.length, end: start + before.length + selected.length };
}

/** Início e fim das linhas tocadas pela seleção. */
function lineRange(value: string, start: number, end: number): [number, number] {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const nl = value.indexOf("\n", end);
  return [from, nl === -1 ? value.length : nl];
}

function prefixLines(value: string, start: number, end: number, prefix: (i: number) => string, placeholder: string): EditResult {
  const [from, to] = lineRange(value, start, end);
  const block = value.slice(from, to) || placeholder;
  const lines = block.split("\n").map((line, i) => prefix(i) + line);
  const text = lines.join("\n");
  return { value: value.slice(0, from) + text + value.slice(to), start: from, end: from + text.length };
}

const TABLE = "| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor 1 | Valor 2 |";

export function applyFormat(value: string, start: number, end: number, kind: FormatKind): EditResult {
  switch (kind) {
    case "bold":
      return wrap(value, start, end, "**", "**", "texto em negrito");
    case "italic":
      return wrap(value, start, end, "*", "*", "texto em itálico");
    case "code":
      return wrap(value, start, end, "`", "`", "código");
    case "heading":
      return prefixLines(value, start, end, () => "## ", "Título da seção");
    case "list":
      return prefixLines(value, start, end, () => "- ", "item da lista");
    case "numbered":
      return prefixLines(value, start, end, (i) => `${i + 1}. `, "primeiro passo");
    case "quote":
      return prefixLines(value, start, end, () => "> ", "citação");
    case "codeblock": {
      const selected = value.slice(start, end) || "comando ou código";
      const lead = start > 0 && value[start - 1] !== "\n" ? "\n" : "";
      const text = `${lead}\`\`\`\n${selected}\n\`\`\`\n`;
      const from = start + lead.length + 4;
      return { value: value.slice(0, start) + text + value.slice(end), start: from, end: from + selected.length };
    }
    case "link": {
      const label = value.slice(start, end) || "texto do link";
      const text = `[${label}](https://)`;
      const urlStart = start + label.length + 3;
      return { value: value.slice(0, start) + text + value.slice(end), start: urlStart, end: urlStart + "https://".length };
    }
    case "table": {
      const lead = start > 0 && value[start - 1] !== "\n" ? "\n\n" : "";
      return { value: value.slice(0, start) + lead + TABLE + "\n" + value.slice(end), start: start + lead.length, end: start + lead.length + TABLE.length };
    }
  }
}
