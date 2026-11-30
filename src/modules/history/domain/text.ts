// Normalização de texto para pesquisa: sem diferença de maiúsculas e acentos.
// A mesma tradução de caracteres é usada no SQL (SQL_ACCENTS), para que o texto
// pesquisado e o texto do banco sejam comparados da mesma forma.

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
