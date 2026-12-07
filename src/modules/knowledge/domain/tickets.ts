// Vínculo de artigos com PRs e rascunho de artigo a partir da solução de um PR.
// Só o que o PR tem de aproveitável como conhecimento: título, descrição do problema e solução aplicada.
// Comentários (internos ou não), observações, solicitante e responsável nunca entram no rascunho.

export const MAX_TICKET_LINKS = 20;

const TICKET_NUMBER = /^PR-\d{4}-\d{4,}$/;

export type ParsedTickets = { numbers: string[]; invalid: string[] };

/** "pr-2026-0001, PR-2026-0002" → números normalizados, sem repetição; o que não tem formato de PR vai para `invalid`. */
export function parseTicketList(text: string | undefined): ParsedTickets {
  const numbers: string[] = [];
  const invalid: string[] = [];
  for (const raw of (text ?? "").split(/[\s,;]+/)) {
    const value = raw.trim().toUpperCase();
    if (!value) continue;
    if (!TICKET_NUMBER.test(value)) invalid.push(raw.trim());
    else if (!numbers.includes(value)) numbers.push(value);
  }
  return { numbers, invalid };
}

export type SolutionSource = {
  number: string;
  title: string;
  description: string;
  solution: string;
  /** Data de conclusão já formatada (dd/mm/aaaa). */
  closedOn: string;
};

export type ArticleDraft = { title: string; summary: string; content: string };

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function buildSolutionDraft(source: SolutionSource): ArticleDraft {
  const title = clip(`Como resolver: ${oneLine(source.title)}`, 200);
  const summary = clip(`Solução aplicada no ${source.number}: ${oneLine(source.solution)}`, 500);
  const content = [
    "## Problema",
    "",
    source.description.replace(/\r\n?/g, "\n").trim(),
    "",
    "## Solução",
    "",
    source.solution.replace(/\r\n?/g, "\n").trim(),
    "",
    "## Origem",
    "",
    `Baseado no ${source.number}, concluído em ${source.closedOn}. Revise o texto e generalize antes de publicar.`,
  ].join("\n");
  return { title, summary, content };
}
