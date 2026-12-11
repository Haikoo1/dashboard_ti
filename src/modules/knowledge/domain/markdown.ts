// Markdown dos artigos: leitura do texto e montagem de uma árvore de blocos.
//
// O conteúdo é sempre texto. Nada aqui gera HTML: a tela monta elementos React a partir da
// árvore, então um "<script>" digitado aparece como texto. Links só aceitam http, https,
// mailto e endereços internos ("/..."); imagens só http e https.
//
// Suportado: títulos, parágrafos, listas (simples), citações, blocos de código, tabelas,
// linha horizontal, negrito, itálico, código em linha, links e imagens.
import { slugify } from "./slug";

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "image"; src: string; alt: string }
  | { t: "br" };

export type Block =
  | { type: "heading"; level: 2 | 3 | 4; id: string; inline: Inline[] }
  | { type: "paragraph"; inline: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "quote"; blocks: Block[] }
  | { type: "code"; lang: string | null; text: string }
  | { type: "table"; header: Inline[][]; rows: Inline[][][] }
  | { type: "rule" };

export type Heading = { id: string; level: 2 | 3 | 4; text: string };

/** Endereço seguro para link: http, https, mailto ou interno ("/..."). Caso contrário, null. */
export function safeLinkUrl(url: string): string | null {
  try {
    // Interno: o navegador precisa continuar no mesmo site ("//x" e "/\x" levam para outro).
    if (url.startsWith("/")) return new URL(url, "http://interno.invalid").host === "interno.invalid" ? url : null;
    const parsed = new URL(url);
    return ["http:", "https:", "mailto:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function safeImageUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Texto em linha
// ---------------------------------------------------------------------------

const CODE = /`([^`\n]+)`/y;
// O endereço aceita um nível de parênteses (ex.: páginas da Wikipédia).
const IMAGE = /!\[([^\]\n]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\s*\)/y;
const LINK = /\[([^\]\n]+)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\s*\)/y;
const STRONG = /\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*/y;
const EM = /\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*/y;

function match(re: RegExp, src: string, at: number): RegExpExecArray | null {
  re.lastIndex = at;
  return re.exec(src);
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ t: "text", v: text });
    text = "";
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\n") {
      flush();
      out.push({ t: "br" });
      i++;
      continue;
    }
    let m: RegExpExecArray | null = null;
    if (ch === "`" && (m = match(CODE, src, i))) {
      flush();
      out.push({ t: "code", v: m[1] });
    } else if (ch === "!" && (m = match(IMAGE, src, i))) {
      const url = safeImageUrl(m[2]);
      flush();
      out.push(url ? { t: "image", src: url, alt: m[1] } : { t: "text", v: m[0] });
    } else if (ch === "[" && (m = match(LINK, src, i))) {
      const href = safeLinkUrl(m[2]);
      flush();
      if (href) out.push({ t: "link", href, c: parseInline(m[1]) });
      else out.push(...parseInline(m[1]));
    } else if (ch === "*" && (m = match(STRONG, src, i))) {
      flush();
      out.push({ t: "strong", c: parseInline(m[1]) });
    } else if (ch === "*" && (m = match(EM, src, i))) {
      flush();
      out.push({ t: "em", c: parseInline(m[1]) });
    }
    if (m) {
      i += m[0].length;
      continue;
    }
    text += ch;
    i++;
  }
  flush();
  return out;
}

/** Texto puro de um trecho em linha (para índice e títulos). */
export function inlineText(inline: Inline[]): string {
  return inline
    .map((n) => {
      switch (n.t) {
        case "text":
        case "code":
          return n.v;
        case "br":
          return " ";
        case "image":
          return n.alt;
        default:
          return inlineText(n.c);
      }
    })
    .join("");
}

// ---------------------------------------------------------------------------
// Blocos
// ---------------------------------------------------------------------------

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/** Linha que fecha o bloco: só a cerca, do mesmo tipo e de tamanho igual ou maior. */
function closesFence(line: string, marker: string): boolean {
  const t = line.trim();
  return t.length >= marker.length && t === t[0].repeat(t.length) && t[0] === marker[0];
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

const startsBlock = (line: string, next: string | undefined) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || LIST_ITEM.test(line) || (line.includes("|") && next !== undefined && TABLE_SEPARATOR.test(next));

/** Quantos títulos usam cada id, para repetir "passos" como "passos-2". */
function uniqueId(base: string, used: Map<string, number>): string {
  const n = (used.get(base) ?? 0) + 1;
  used.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
}

function parseBlocks(lines: string[], used: Map<string, number>): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !closesFence(lines[i], marker)) {
        body.push(lines[i]);
        i++;
      }
      i++; // fecha (ou fim do texto, se o bloco ficou aberto)
      blocks.push({ type: "code", lang: fence[2] || null, text: body.join("\n") });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const n = heading[1].length;
      const inline = parseInline(heading[2]);
      const id = uniqueId(slugify(inlineText(inline)), used);
      blocks.push({ type: "heading", level: n === 1 ? 2 : (Math.min(n, 4) as 2 | 3 | 4), id, inline });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(QUOTE.exec(lines[i])![1]);
        i++;
      }
      blocks.push({ type: "quote", blocks: parseBlocks(inner, used) });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1])) {
      const header = splitRow(line).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        const cells = splitRow(lines[i]);
        // Toda linha tem o mesmo número de colunas do cabeçalho.
        rows.push(header.map((_, c) => parseInline(cells[c] ?? "")));
        i++;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }

    const first = LIST_ITEM.exec(line);
    if (first) {
      const ordered = /\d/.test(first[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const item = LIST_ITEM.exec(lines[i]);
        if (item) {
          items.push(item[3]);
          i++;
        } else if (lines[i].trim() !== "" && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += `\n${lines[i].trim()}`;
          i++;
        } else break;
      }
      blocks.push({ type: "list", ordered, items: items.map(parseInline) });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && (paragraph.length === 0 || !startsBlock(lines[i], lines[i + 1]))) {
      paragraph.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "paragraph", inline: parseInline(paragraph.join("\n")) });
  }
  return blocks;
}

export function parseMarkdown(text: string): Block[] {
  return parseBlocks(text.replace(/\r\n?/g, "\n").split("\n"), new Map());
}

/** Títulos do texto, na ordem, para o índice da página. */
export function extractHeadings(blocks: Block[]): Heading[] {
  return blocks.flatMap((b): Heading[] => {
    if (b.type === "heading") return [{ id: b.id, level: b.level, text: inlineText(b.inline) }];
    if (b.type === "quote") return extractHeadings(b.blocks);
    return [];
  });
}

/** O índice só aparece em texto com seções suficientes. */
export const MIN_HEADINGS_FOR_INDEX = 3;
