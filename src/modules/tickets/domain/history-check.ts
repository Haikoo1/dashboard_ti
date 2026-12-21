// Conferência do histórico de um PR: reconstrói o PR a partir dos eventos
// (pr_eventos), na ordem em que aconteceram, e compara com o que está gravado
// na tabela prs. Também confere que cada evento parte do estado deixado pelo
// anterior e que os prazos seguem a política de SLA (domain/sla.ts).
//
// Função pura e somente leitura: devolve a lista de problemas encontrados
// (vazia = histórico íntegro). Usada nos testes e no script "npm run db:check".
import type { TicketEventType, TicketStatus } from "@/generated/prisma/enums";
import { calendarDeadlinesAtOpening, deadlinesAtOpening, deadlinesOnPriorityChange, type SlaPolicy } from "./sla";

export type HistoryTicket = {
  number: string;
  status: TicketStatus;
  title: string;
  description: string;
  categoryId: number;
  priorityId: number;
  requesterId: number | null;
  assigneeId: number | null;
  printerId?: number | null;
  openedAt: Date;
  firstResponseAt: Date | null;
  responseDueAt: Date;
  dueAt: Date;
  closedAt: Date | null;
};

export type HistoryEvent = {
  id: number;
  type: TicketEventType;
  actorId: number;
  createdAt: Date;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  fromPriorityId: number | null;
  toPriorityId: number | null;
  fromAssigneeId: number | null;
  toAssigneeId: number | null;
  fromDueAt: Date | null;
  toDueAt: Date | null;
  fromResponseDueAt: Date | null;
  toResponseDueAt: Date | null;
  detail: string | null;
  commentId: number | null;
  changes: unknown;
};

/** Eventos já ordenados por (createdAt, id). Prioridades por id, com o SLA. */
export function checkTicketHistory(
  ticket: HistoryTicket,
  events: HistoryEvent[],
  priorities: ReadonlyMap<number, SlaPolicy>,
): string[] {
  const problems: string[] = [];
  const fail = (message: string) => problems.push(message);
  const t = (d: Date | null) => d?.getTime() ?? null;
  const fmt = (d: Date | null) => d?.toISOString() ?? "vazio";

  if (events.length === 0) return ["PR sem nenhum evento no histórico"];
  const [first] = events;
  if (first.type !== "CRIADO" || first.toStatus !== "ABERTO") fail("o primeiro evento não é a abertura (CRIADO → Aberto)");
  if (t(first.createdAt) !== t(ticket.openedAt)) fail("o evento de abertura não tem a mesma data/hora da abertura do PR");
  if (events.filter((e) => e.type === "CRIADO").length !== 1) fail("mais de um evento de abertura");

  // Valores iniciais: o "de" da primeira alteração de cada campo (ou o atual, se nunca mudou).
  const firstPriority = events.find((e) => e.type === "PRIORIDADE_ALTERADA");
  const firstChange = (field: string) => {
    const e = events.find((ev) => ev.type === "DADOS_ALTERADOS" && changeOf(ev.changes, field));
    return e ? changeOf(e.changes, field)!.de : undefined;
  };

  const state = {
    status: "ABERTO" as TicketStatus,
    assigneeId: null as number | null,
    priorityId: firstPriority?.fromPriorityId ?? ticket.priorityId,
    dueAt: firstPriority?.fromDueAt ?? ticket.dueAt,
    responseDueAt: firstPriority?.fromResponseDueAt ?? ticket.responseDueAt,
    firstResponseAt: null as Date | null,
    closedAt: null as Date | null,
    title: (firstChange("titulo") as string | undefined) ?? ticket.title,
    description: (firstChange("descricao") as string | undefined) ?? ticket.description,
    categoryId: (idOf(firstChange("categoria")) ?? ticket.categoryId) as number,
    // Todo vínculo com impressora passa por um evento (abertura ou edição).
    printerId: null as number | null,
  };

  // Prazos da abertura = abertura + SLA da prioridade inicial.
  const initialSla = priorities.get(state.priorityId);
  if (!initialSla) fail(`prioridade inicial ${state.priorityId} não encontrada`);
  else {
    // Vale a regra de expediente ou a antiga (tempo corrido), de antes da regra de expediente.
    const expected = deadlinesAtOpening(ticket.openedAt, initialSla);
    const legacy = calendarDeadlinesAtOpening(ticket.openedAt, initialSla);
    if (t(state.dueAt) !== t(expected.dueAt) && t(state.dueAt) !== t(legacy.dueAt)) {
      fail(`prazo de resolução da abertura ${fmt(state.dueAt)} ≠ abertura + SLA (${fmt(expected.dueAt)})`);
    }
    if (t(state.responseDueAt) !== t(expected.responseDueAt) && t(state.responseDueAt) !== t(legacy.responseDueAt)) {
      fail(`prazo de resposta da abertura ${fmt(state.responseDueAt)} ≠ abertura + SLA (${fmt(expected.responseDueAt)})`);
    }
  }

  const applyPrinter = (change: { de: unknown; para: unknown } | null) => {
    if (!change) return;
    if ((idOf(change.de) ?? null) !== state.printerId) fail("impressora anterior não confere");
    state.printerId = idOf(change.para) ?? null;
  };

  for (const [i, e] of events.entries()) {
    const where = `evento #${e.id} (${e.type})`;
    if (i > 0 && e.createdAt.getTime() < events[i - 1].createdAt.getTime()) fail(`${where} fora de ordem`);
    if (e.createdAt.getTime() < ticket.openedAt.getTime()) fail(`${where} anterior à abertura`);

    // Primeira resposta: primeira ação (fora abertura e edição) de quem não é o solicitante.
    const hadFirstResponse = state.firstResponseAt !== null;
    if (e.type !== "CRIADO" && e.type !== "DADOS_ALTERADOS" && state.firstResponseAt === null && e.actorId !== ticket.requesterId) {
      state.firstResponseAt = e.createdAt;
    }

    const closed = state.status === "CONCLUIDO" || state.status === "CANCELADO";
    if (closed && e.type !== "COMENTARIO" && !(e.type === "STATUS_ALTERADO" && state.status === "CONCLUIDO")) {
      fail(`${where} altera um PR já encerrado`);
    }

    switch (e.type) {
      case "CRIADO":
        applyPrinter(changeOf(e.changes, "impressora"));
        break;
      case "STATUS_ALTERADO":
        if (e.fromStatus !== state.status) fail(`${where}: status anterior ${e.fromStatus} ≠ ${state.status}`);
        if (!e.toStatus) fail(`${where} sem status novo`);
        else {
          const needsDetail = e.toStatus === "PENDENTE" || e.toStatus === "CONCLUIDO" || e.toStatus === "CANCELADO" || state.status === "CONCLUIDO";
          if (needsDetail && !e.detail?.trim()) fail(`${where} sem o texto obrigatório (motivo, solução ou justificativa)`);
          state.status = e.toStatus;
          state.closedAt = e.toStatus === "CONCLUIDO" || e.toStatus === "CANCELADO" ? e.createdAt : null;
        }
        break;
      case "ATRIBUIDO":
        if (e.fromAssigneeId !== state.assigneeId) fail(`${where}: responsável anterior ${e.fromAssigneeId} ≠ ${state.assigneeId}`);
        state.assigneeId = e.toAssigneeId;
        break;
      case "PRIORIDADE_ALTERADA": {
        if (e.fromPriorityId !== state.priorityId) fail(`${where}: prioridade anterior ${e.fromPriorityId} ≠ ${state.priorityId}`);
        if (t(e.fromDueAt) !== t(state.dueAt)) fail(`${where}: prazo anterior ${fmt(e.fromDueAt)} ≠ ${fmt(state.dueAt)}`);
        if (t(e.fromResponseDueAt) !== t(state.responseDueAt)) {
          fail(`${where}: prazo de resposta anterior ${fmt(e.fromResponseDueAt)} ≠ ${fmt(state.responseDueAt)}`);
        }
        const from = priorities.get(state.priorityId);
        const to = e.toPriorityId === null ? undefined : priorities.get(e.toPriorityId);
        if (from && to) {
          const base = { openedAt: ticket.openedAt, dueAt: state.dueAt, responseDueAt: state.responseDueAt };
          const next = deadlinesOnPriorityChange(base, from, to, e.createdAt);
          const old = deadlinesOnPriorityChange(base, from, to, e.createdAt, calendarDeadlinesAtOpening);
          // Primeira resposta já registrada antes desta mudança: o prazo dela não muda.
          const response = hadFirstResponse ? state.responseDueAt : next.responseDueAt;
          const oldResponse = hadFirstResponse ? state.responseDueAt : old.responseDueAt;
          if (t(e.toDueAt) !== t(next.dueAt) && t(e.toDueAt) !== t(old.dueAt)) {
            fail(`${where}: novo prazo ${fmt(e.toDueAt)} ≠ regra de SLA (${fmt(next.dueAt)})`);
          }
          if (t(e.toResponseDueAt) !== t(response) && t(e.toResponseDueAt) !== t(oldResponse)) {
            fail(`${where}: novo prazo de resposta ${fmt(e.toResponseDueAt)} ≠ regra de SLA (${fmt(response)})`);
          }
        } else fail(`${where}: prioridade não encontrada`);
        state.priorityId = e.toPriorityId ?? state.priorityId;
        state.dueAt = e.toDueAt ?? state.dueAt;
        state.responseDueAt = e.toResponseDueAt ?? state.responseDueAt;
        break;
      }
      case "COMENTARIO":
        if (e.commentId === null) fail(`${where} sem o comentário vinculado`);
        break;
      case "DADOS_ALTERADOS": {
        const title = changeOf(e.changes, "titulo");
        const description = changeOf(e.changes, "descricao");
        const category = changeOf(e.changes, "categoria");
        const printer = changeOf(e.changes, "impressora");
        applyPrinter(printer);
        if (!title && !description && !category && !printer) fail(`${where} sem alterações registradas`);
        if (title) {
          if (title.de !== state.title) fail(`${where}: título anterior não confere`);
          state.title = String(title.para);
        }
        if (description) {
          if (description.de !== state.description) fail(`${where}: descrição anterior não confere`);
          state.description = String(description.para);
        }
        if (category) {
          if (idOf(category.de) !== state.categoryId) fail(`${where}: categoria anterior não confere`);
          state.categoryId = idOf(category.para) ?? state.categoryId;
        }
        break;
      }
    }
  }

  // Estado reconstruído x estado gravado.
  const compare = (label: string, rebuilt: unknown, stored: unknown) => {
    if (rebuilt !== stored) fail(`${label}: histórico dá ${String(rebuilt)}, gravado ${String(stored)}`);
  };
  compare("status", state.status, ticket.status);
  compare("responsável", state.assigneeId, ticket.assigneeId);
  compare("prioridade", state.priorityId, ticket.priorityId);
  compare("categoria", state.categoryId, ticket.categoryId);
  compare("impressora", state.printerId, ticket.printerId ?? null);
  compare("título", state.title, ticket.title);
  compare("descrição", state.description === ticket.description, true);
  // Prazo refeito pela regra de expediente depois do fato (script "npm run prazos:recalcular"): o gravado
  // pode ser o do expediente (abertura + SLA da prioridade atual) em vez do que os eventos dão.
  const finalSla = priorities.get(state.priorityId);
  const recalculated = finalSla ? deadlinesAtOpening(ticket.openedAt, finalSla) : null;
  const sameOrRecalculated = (rebuilt: Date | null, stored: Date, rule: Date | undefined) =>
    t(rebuilt) === t(stored) || (rule !== undefined && t(stored) === t(rule) && t(stored)! > (t(rebuilt) ?? 0));
  if (!sameOrRecalculated(state.dueAt, ticket.dueAt, recalculated?.dueAt)) compare("prazo de resolução", fmt(state.dueAt), fmt(ticket.dueAt));
  if (!sameOrRecalculated(state.responseDueAt, ticket.responseDueAt, recalculated?.responseDueAt)) {
    compare("prazo de resposta", fmt(state.responseDueAt), fmt(ticket.responseDueAt));
  }
  compare("primeira resposta", fmt(state.firstResponseAt), fmt(ticket.firstResponseAt));
  compare("encerramento", fmt(state.closedAt), fmt(ticket.closedAt));
  return problems;
}

function changeOf(changes: unknown, field: string): { de: unknown; para: unknown } | null {
  if (!changes || typeof changes !== "object") return null;
  const value = (changes as Record<string, unknown>)[field];
  return value && typeof value === "object" && "de" in value && "para" in value ? (value as { de: unknown; para: unknown }) : null;
}

function idOf(value: unknown): number | undefined {
  return value && typeof value === "object" && "id" in value && typeof value.id === "number" ? value.id : undefined;
}
