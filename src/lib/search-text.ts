// Normalização de texto para pesquisa: sem diferença de maiúsculas e acentos.
// A mesma tradução de caracteres é usada no SQL (SQL_ACCENTS), para que o texto
// pesquisado e o texto do banco sejam comparados da mesma forma.
// Usada pelo Histórico e pela Base de Conhecimento.

/** Letras acentuadas e as equivalentes sem acento (mesma ordem nas duas strings). */
export const SQL_ACCENTS = { from: "áàâãäéèêëíìîïóòôõöúùûüçñ", to: "aaaaaeeeeiiiiooooouuuucn" } as const;

/** Minúsculas, sem acentos e com espaços simples. */
export function normalizeText(value: string): string {
  const lower = value.toLowerCase();
  let out = "";
  for (const ch of lower) {
    const i = SQL_ACCENTS.from.indexOf(ch);
    out += i >= 0 ? SQL_ACCENTS.to[i] : ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Termos da pesquisa (palavras), normalizados e sem repetição. Máximo de 8 termos. */
export function searchTerms(value: string): string[] {
  return [...new Set(normalizeText(value).split(" ").filter((t) => t.length > 0))].slice(0, 8);
}

/** Escapa os curingas do LIKE (% e _) e a barra invertida, para buscar o texto literal. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// ---------------------------------------------------------------------------
// Destaque dos termos no texto (sem diferença de acentos e maiúsculas)
// ---------------------------------------------------------------------------

/** Mesma tradução do normalizeText, mas letra a letra (mantém as posições do texto original). */
function normalizeChars(text: string): string {
  let out = "";
  for (const ch of text) {
    const lower = ch.toLowerCase();
    const i = SQL_ACCENTS.from.indexOf(lower);
    out += i >= 0 ? SQL_ACCENTS.to[i] : lower.length === ch.length ? lower : ch;
  }
  return out;
}

export type TextPart = { text: string; match: boolean };

/** Divide o texto em trechos, marcando os que correspondem a algum termo da pesquisa. */
export function highlightParts(text: string, terms: string[]): TextPart[] {
  const normalized = normalizeChars(text);
  if (terms.length === 0 || normalized.length !== text.length) return [{ text, match: false }];

  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    if (!term) continue;
    for (let i = normalized.indexOf(term); i >= 0; i = normalized.indexOf(term, i + term.length)) {
      for (let j = i; j < i + term.length; j++) marked[j] = true;
    }
  }

  const parts: TextPart[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts.at(-1);
    if (last && last.match === marked[i]) last.text += text[i];
    else parts.push({ text: text[i], match: marked[i] });
  }
  return parts;
}
