// Identificação de problemas recorrentes (determinística, sem inteligência artificial).
//
// Regra: dois PRs tratam do mesmo problema quando os TÍTULOS são semelhantes:
// depois de normalizados (minúsculas, sem acentos, sem palavras vazias) e
// reduzidos a um radical simples (os 5 primeiros caracteres: "imprime" e
// "imprimem" viram "impri"), compartilham pelo menos SIMILARITY_THRESHOLD das
// palavras (índice de Jaccard). Mesma categoria ou mesmo setor NUNCA bastam: servem só
// como filtros e como informação do grupo.
import { zonedDateParts } from "@/lib/time-zone";
import { normalizeText } from "./text";

/** Fração mínima de palavras em comum (entre o total de palavras distintas dos dois títulos). */
export const SIMILARITY_THRESHOLD = 0.6;

/** Palavras que não identificam o problema (artigos, preposições, "não"...). */
const STOPWORDS = new Set([
  "a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas",
  "para", "pra", "por", "pelo", "pela", "com", "sem", "ao", "aos", "que", "se", "nao", "ou", "mais", "muito", "meu", "minha",
]);

/** Tamanho do radical: palavras maiores são comparadas só pelo início. */
export const STEM_LENGTH = 5;

/** Radicais das palavras significativas do título ("Impressoras não imprimem" → ["impre", "impri"]). */
export function titleTokens(title: string): string[] {
  const words = normalizeText(title)
    .replace(/\be-mail/g, "email") // "e-mail" e "email" são a mesma palavra
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .map((w) => w.slice(0, STEM_LENGTH));
  return [...new Set(words)].sort();
}

/** Índice de Jaccard: palavras em comum ÷ palavras distintas dos dois conjuntos. */
export function similarity(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  const setB = new Set(b);
  const common = a.filter((w) => setB.has(w)).length;
  return common / (a.length + b.length - common);
}

export type RecurrenceTicket = {
  id: number;
  number: string;
  title: string;
  openedAt: Date;
  sectorName: string;
  categoryName: string;
  /** Mês da abertura (AAAA-MM, fuso do sistema), calculado uma vez por PR (ver monthOf). */
  month: string;
};

export type RecurrenceGroup = {
  /** Título mais frequente do grupo (o "nome" do problema); empate: o registrado primeiro. */
  label: string;
  /** Radicais que caracterizam o grupo (do primeiro conjunto de títulos). */
  keywords: string[];
  count: number;
  tickets: RecurrenceTicket[];
  firstAt: Date;
  lastAt: Date;
  sectors: { name: string; count: number }[];
  categories: { name: string; count: number }[];
  /** Mês com mais ocorrências (AAAA-MM, horário do sistema) e quantas. */
  peak: { month: string; count: number };
  /** Ocorrências por mês (AAAA-MM). */
  monthly: { month: string; count: number }[];
};

/**
 * Agrupa os PRs por títulos semelhantes. Determinístico: primeiro junta títulos
 * com as mesmas palavras; depois une esses conjuntos, dos maiores para os
 * menores, a um grupo cujo primeiro conjunto seja semelhante o suficiente.
 */
export function groupRecurring(tickets: RecurrenceTicket[], minOccurrences: number): RecurrenceGroup[] {
  const bySignature = new Map<string, { tokens: string[]; tickets: RecurrenceTicket[] }>();
  for (const t of tickets) {
    const tokens = titleTokens(t.title);
    if (tokens.length === 0) continue;
    const key = tokens.join(" ");
    const entry = bySignature.get(key) ?? { tokens, tickets: [] };
    entry.tickets.push(t);
    bySignature.set(key, entry);
  }

  const signatures = [...bySignature.entries()].sort(
    ([ka, a], [kb, b]) => b.tickets.length - a.tickets.length || ka.localeCompare(kb),
  );
  const clusters: { tokens: string[]; tickets: RecurrenceTicket[] }[] = [];
  for (const [, sig] of signatures) {
    const target = clusters.find((c) => similarity(c.tokens, sig.tokens) >= SIMILARITY_THRESHOLD);
    if (target) target.tickets.push(...sig.tickets);
    else clusters.push({ tokens: sig.tokens, tickets: [...sig.tickets] });
  }

  return clusters
    .filter((c) => c.tickets.length >= minOccurrences)
    .map((c) => describeGroup(c.tokens, c.tickets))
    .sort((a, b) => b.count - a.count || b.lastAt.getTime() - a.lastAt.getTime() || a.label.localeCompare(b.label));
}

function describeGroup(tokens: string[], tickets: RecurrenceTicket[]): RecurrenceGroup {
  const sorted = [...tickets].sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime() || b.id - a.id);
  const monthly = countBy(sorted, (t) => t.month).sort((a, b) => a.name.localeCompare(b.name));
  const peak = [...monthly].sort((a, b) => b.count - a.count || b.name.localeCompare(a.name))[0];
  // Nome do grupo: o título mais frequente; em empate, o que foi registrado primeiro.
  const titleCounts = countBy(sorted, (t) => t.title);
  const top = titleCounts[0].count;
  const oldestFirst = [...sorted].reverse();
  const label = oldestFirst.find((t) => titleCounts.some((c) => c.name === t.title && c.count === top))!.title;
  return {
    label,
    keywords: tokens,
    count: sorted.length,
    tickets: sorted,
    firstAt: sorted.at(-1)!.openedAt,
    lastAt: sorted[0].openedAt,
    sectors: countBy(sorted, (t) => t.sectorName),
    categories: countBy(sorted, (t) => t.categoryName),
    peak: { month: peak.name, count: peak.count },
    monthly: monthly.map((m) => ({ month: m.name, count: m.count })),
  };
}

/** Meses já calculados, por hora cheia (o fuso de Cuiabá só muda em horas inteiras). */
const monthCache = new Map<number, string>();
const HOUR = 3_600_000;

/** Mês (AAAA-MM) no horário do sistema. */
export function monthOf(instant: Date): string {
  const hour = Math.floor(instant.getTime() / HOUR);
  const cached = monthCache.get(hour);
  if (cached) return cached;
  const { year, month } = zonedDateParts(instant);
  const value = `${year}-${String(month).padStart(2, "0")}`;
  if (monthCache.size > 100_000) monthCache.clear();
  monthCache.set(hour, value);
  return value;
}

/** Contagem por valor, do mais frequente para o menos (empate: ordem alfabética). */
export function countBy<T>(items: T[], key: (item: T) => string): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** "2026-03" → "mar/2026" */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${names[m - 1]}/${year}`;
}
