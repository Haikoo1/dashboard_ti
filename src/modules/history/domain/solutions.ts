// Pesquisa de soluções anteriores: filtros do endereço, pesos da relevância e
// destaque dos termos encontrados. As soluções são referência: nada é aplicado
// automaticamente a outro PR.
import { z } from "zod";
import { parseIsoDate } from "@/lib/time-zone";
import { SQL_ACCENTS } from "./text";

export const SOLUTIONS_PAGE_SIZE = 10;

/**
 * Peso de cada campo na relevância (por termo encontrado). A solução pesa mais:
 * é o que se procura; o número identifica o PR exato.
 */
export const SOLUTION_WEIGHTS = { number: 5, solution: 3, title: 2, description: 1, category: 1 } as const;

/** Sugestões exibidas antes da primeira pesquisa. */
export const SOLUTION_EXAMPLES = ["impressora não imprime", "computador lento", "vpn", "usuário bloqueado", "e-mail", "erro sistema"];

export type SolutionFilters = {
  q?: string;
  categoryId?: number;
  closedFrom?: string;
  closedTo?: string;
  page: number;
};

export const SOLUTION_PARAM = {
  q: "busca",
  categoryId: "categoria",
  closedFrom: "concluido_de",
  closedTo: "concluido_ate",
  page: "pagina",
} as const satisfies Record<keyof SolutionFilters, string>;

type SearchParams = Record<string, string | string[] | undefined>;

const FIELDS = {
  q: z.string().trim().min(1).max(100),
  categoryId: z.coerce.number().int().positive(),
  closedFrom: z.string().refine((v) => parseIsoDate(v) !== null),
  closedTo: z.string().refine((v) => parseIsoDate(v) !== null),
  page: z.coerce.number().int().positive(),
} as const;

export function parseSolutionFilters(params: SearchParams): { filters: SolutionFilters; ignored: string[] } {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const result: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [key, schema] of Object.entries(FIELDS)) {
    const name = SOLUTION_PARAM[key as keyof typeof SOLUTION_PARAM];
    const raw = first(params[name]);
    if (raw === undefined || raw === "") continue;
    const parsed = schema.safeParse(raw);
    if (parsed.success) result[key] = parsed.data;
    else ignored.push(name);
  }
  return { filters: { ...(result as Partial<SolutionFilters>), page: (result.page as number | undefined) ?? 1 }, ignored };
}

export function solutionFiltersToQuery(filters: Partial<SolutionFilters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === "") continue;
    if (key === "page" && value === 1) continue;
    params.set(SOLUTION_PARAM[key as keyof typeof SOLUTION_PARAM], String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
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
