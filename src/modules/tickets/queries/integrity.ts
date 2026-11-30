// Conferência de integridade dos PRs de um banco (somente leitura).
// Usada nos testes e no script "npm run db:check".
import type { PrismaClient } from "@/generated/prisma/client";
import { getStatusSnapshot } from "@/modules/dashboard/queries/indicators";
import { checkTicketHistory } from "../domain/history-check";
import { formatTicketNumber, ticketNumberYear } from "../domain/rules";
import { isOverdue } from "../domain/sla";

type Db = PrismaClient;

export type IntegrityReport = {
  tickets: number;
  events: number;
  comments: number;
  /** Problemas por PR (número → mensagens). Vazio = íntegro. */
  ticketProblems: { number: string; problems: string[] }[];
  /** Problemas gerais do banco (numeração, comentários, regras). */
  generalProblems: string[];
};

export async function checkIntegrity(db: Db, now: Date): Promise<IntegrityReport> {
  const [tickets, events, priorities, comments, counters] = await Promise.all([
    db.ticket.findMany({ orderBy: { id: "asc" } }),
    db.ticketEvent.findMany({ orderBy: [{ ticketId: "asc" }, { createdAt: "asc" }, { id: "asc" }] }),
    db.priority.findMany(),
    db.ticketComment.findMany({ select: { id: true, ticketId: true, authorId: true, createdAt: true } }),
    db.ticketCounter.findMany(),
  ]);
  const sla = new Map(priorities.map((p) => [p.id, p]));
  const byTicket = Map.groupBy(events, (e) => e.ticketId);

  const ticketProblems = tickets
    .map((t) => ({ number: t.number, problems: checkTicketHistory(t, byTicket.get(t.id) ?? [], sla) }))
    .filter((r) => r.problems.length > 0);

  const general: string[] = [];

  // Numeração: PR-AAAA-NNNN do ano da abertura, sem repetição, e o contador
  // de cada ano igual ao maior número já usado.
  const maxByYear = new Map<number, number>();
  for (const t of tickets) {
    const match = /^PR-(\d{4})-(\d{4,})$/.exec(t.number);
    if (!match) {
      general.push(`${t.number}: número fora do formato PR-AAAA-NNNN`);
      continue;
    }
    const [year, seq] = [Number(match[1]), Number(match[2])];
    if (year !== ticketNumberYear(t.openedAt)) general.push(`${t.number}: ano do número diferente do ano da abertura`);
    if (formatTicketNumber(year, seq) !== t.number) general.push(`${t.number}: número com zeros à esquerda fora do padrão`);
    maxByYear.set(year, Math.max(maxByYear.get(year) ?? 0, seq));
  }
  for (const [year, max] of maxByYear) {
    const counter = counters.find((c) => c.year === year);
    if (!counter) general.push(`contador de ${year} ausente (maior número usado: ${max})`);
    else if (counter.last !== max) general.push(`contador de ${year} = ${counter.last}, mas o maior número usado é ${max}`);
  }

  // Comentários: cada um tem exatamente um evento COMENTARIO, do mesmo autor e instante.
  const commentEvents = new Map(events.filter((e) => e.commentId !== null).map((e) => [e.commentId!, e]));
  for (const c of comments) {
    const e = commentEvents.get(c.id);
    if (!e) general.push(`comentário #${c.id} sem evento no histórico`);
    else if (e.ticketId !== c.ticketId || e.actorId !== c.authorId || e.createdAt.getTime() !== c.createdAt.getTime()) {
      general.push(`comentário #${c.id}: evento com PR, autor ou horário diferente`);
    }
  }

  // Regras do banco criadas como NOT VALID (valem para registros novos): conferidas aqui nos antigos.
  const [missingDetail, missingDeadlines] = await Promise.all([
    db.ticketEvent.count({
      where: {
        type: "STATUS_ALTERADO",
        OR: [{ toStatus: { in: ["PENDENTE", "CONCLUIDO", "CANCELADO"] } }, { fromStatus: "CONCLUIDO" }],
        detail: null,
      },
    }),
    db.ticketEvent.count({
      where: { type: "PRIORIDADE_ALTERADA", OR: [{ fromDueAt: null }, { toDueAt: null }, { fromResponseDueAt: null }, { toResponseDueAt: null }] },
    }),
  ]);
  if (missingDetail > 0) general.push(`${missingDetail} mudança(s) de status sem o texto obrigatório`);
  if (missingDeadlines > 0) general.push(`${missingDeadlines} mudança(s) de prioridade sem os prazos registrados`);

  // A situação atual reconstruída pelo Dashboard (a partir dos eventos) = a tabela prs.
  const snapshot = await getStatusSnapshot(db, now);
  const stored = {
    open: tickets.filter((t) => t.status === "ABERTO").length,
    inProgress: tickets.filter((t) => t.status === "EM_ANDAMENTO").length,
    pending: tickets.filter((t) => t.status === "PENDENTE").length,
    overdue: tickets.filter((t) => isOverdue(t.status, t.dueAt, now)).length,
  };
  for (const key of Object.keys(stored) as (keyof typeof stored)[]) {
    if (snapshot[key] !== stored[key]) general.push(`Dashboard (${key}): reconstruído ${snapshot[key]}, gravado ${stored[key]}`);
  }

  return { tickets: tickets.length, events: events.length, comments: comments.length, ticketProblems, generalProblems: general };
}
