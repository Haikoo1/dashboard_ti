import { describe, expect, it } from "vitest";
import { checkTicketHistory, type HistoryEvent, type HistoryTicket } from "./history-check";
import { deadlinesAtOpening } from "./sla";

const H = 60 * 60_000;
const T0 = new Date("2026-03-10T12:00:00Z");
const at = (h: number) => new Date(T0.getTime() + h * H);
// 1 = Crítica (1h/4h), 3 = Média (4h/24h)
const PRIORITIES = new Map([
  [1, { level: 1, responseSlaMinutes: 60, resolutionSlaMinutes: 240 }],
  [3, { level: 3, responseSlaMinutes: 240, resolutionSlaMinutes: 1440 }],
]);
const REQUESTER = 5;
const TECH = 2;

let nextId = 1;
function ev(over: Partial<HistoryEvent>): HistoryEvent {
  return {
    id: nextId++,
    type: "CRIADO",
    actorId: REQUESTER,
    createdAt: T0,
    fromStatus: null,
    toStatus: null,
    fromPriorityId: null,
    toPriorityId: null,
    fromAssigneeId: null,
    toAssigneeId: null,
    fromDueAt: null,
    toDueAt: null,
    fromResponseDueAt: null,
    toResponseDueAt: null,
    detail: null,
    commentId: null,
    changes: null,
    ...over,
  };
}

/** Histórico válido: abre (Média), técnico assume, prioridade vira Crítica, edita o título, pendência, conclui. */
function valid(): { ticket: HistoryTicket; events: HistoryEvent[] } {
  const events = [
    ev({ type: "CRIADO", toStatus: "ABERTO" }),
    ev({ type: "ATRIBUIDO", actorId: TECH, createdAt: at(1), toAssigneeId: TECH }),
    ev({ type: "STATUS_ALTERADO", actorId: TECH, createdAt: at(1), fromStatus: "ABERTO", toStatus: "EM_ANDAMENTO" }),
    // Mais urgente às 2h: menor entre 24h e 2h + 4h = 6h. Resposta já dada: continua 4h.
    ev({
      type: "PRIORIDADE_ALTERADA",
      actorId: TECH,
      createdAt: at(2),
      fromPriorityId: 3,
      toPriorityId: 1,
      fromDueAt: at(24),
      toDueAt: at(6),
      fromResponseDueAt: at(4),
      toResponseDueAt: at(4),
    }),
    ev({ type: "DADOS_ALTERADOS", actorId: TECH, createdAt: at(2.5), changes: { titulo: { de: "Antigo", para: "Novo" } } }),
    ev({ type: "STATUS_ALTERADO", actorId: TECH, createdAt: at(3), fromStatus: "EM_ANDAMENTO", toStatus: "PENDENTE", detail: "Peça" }),
    ev({ type: "COMENTARIO", actorId: REQUESTER, createdAt: at(3.5), commentId: 9 }),
    ev({ type: "STATUS_ALTERADO", actorId: TECH, createdAt: at(5), fromStatus: "PENDENTE", toStatus: "CONCLUIDO", detail: "Trocada" }),
  ];
  const ticket: HistoryTicket = {
    number: "PR-2026-0001",
    status: "CONCLUIDO",
    title: "Novo",
    description: "Descrição do problema",
    categoryId: 1,
    priorityId: 1,
    requesterId: REQUESTER,
    assigneeId: TECH,
    openedAt: T0,
    firstResponseAt: at(1),
    responseDueAt: at(4),
    dueAt: at(6),
    closedAt: at(5),
  };
  return { ticket, events };
}

const check = ({ ticket, events }: ReturnType<typeof valid>) => checkTicketHistory(ticket, events, PRIORITIES);

describe("checkTicketHistory", () => {
  it("histórico válido não tem problemas", () => {
    expect(check(valid())).toEqual([]);
  });

  it("detecta campo gravado diferente do histórico", () => {
    const cases: [Partial<HistoryTicket>, string][] = [
      [{ status: "EM_ANDAMENTO" }, "status"],
      [{ assigneeId: 7 }, "responsável"],
      [{ priorityId: 3 }, "prioridade"],
      [{ title: "Outro" }, "título"],
      [{ dueAt: at(24) }, "prazo de resolução"],
      [{ firstResponseAt: at(2) }, "primeira resposta"],
      [{ closedAt: null }, "encerramento"],
    ];
    for (const [over, label] of cases) {
      const v = valid();
      const problems = check({ ...v, ticket: { ...v.ticket, ...over } });
      expect(problems.some((p) => p.startsWith(label)), label).toBe(true);
    }
  });

  it("detecta evento que não parte do estado anterior", () => {
    const v = valid();
    v.events[5] = { ...v.events[5], fromStatus: "ABERTO" };
    expect(check(v)).toContainEqual(expect.stringContaining("status anterior ABERTO ≠ EM_ANDAMENTO"));
  });

  it("detecta prazo fora da regra de SLA e texto obrigatório ausente", () => {
    const v = valid();
    v.events[3] = { ...v.events[3], toDueAt: at(8) };
    v.ticket.dueAt = at(8);
    v.events[7] = { ...v.events[7], detail: "  " };
    const problems = check(v);
    expect(problems).toContainEqual(expect.stringContaining("regra de SLA"));
    expect(problems).toContainEqual(expect.stringContaining("texto obrigatório"));
  });

  it("detecta histórico sem abertura e alteração depois do encerramento", () => {
    const v = valid();
    expect(check({ ...v, events: v.events.slice(1) })).toContainEqual(expect.stringContaining("abertura"));
    const late = valid();
    late.events.push(ev({ type: "ATRIBUIDO", actorId: TECH, createdAt: at(6), fromAssigneeId: TECH, toAssigneeId: 7 }));
    late.ticket.assigneeId = 7;
    expect(check(late)).toContainEqual(expect.stringContaining("altera um PR já encerrado"));
  });

  it("prazo de abertura precisa ser abertura + SLA da prioridade inicial", () => {
    const v = valid();
    v.events[3] = { ...v.events[3], fromDueAt: at(20) };
    expect(check(v)).toContainEqual(expect.stringContaining("abertura + SLA"));
  });

  it("aceita prazo de abertura pela regra de expediente (PR novo)", () => {
    const media = PRIORITIES.get(3)!;
    const { responseDueAt, dueAt } = deadlinesAtOpening(T0, media);
    const ticket: HistoryTicket = {
      number: "PR-2026-0002",
      status: "ABERTO",
      title: "T",
      description: "D",
      categoryId: 1,
      priorityId: 3,
      requesterId: REQUESTER,
      assigneeId: null,
      openedAt: T0,
      firstResponseAt: null,
      responseDueAt,
      dueAt,
      closedAt: null,
    };
    expect(checkTicketHistory(ticket, [ev({ type: "CRIADO", toStatus: "ABERTO" })], PRIORITIES)).toEqual([]);
  });

  it("aceita PR antigo cujo prazo foi refeito pela regra de expediente, e recusa prazo qualquer", () => {
    const events = [
      ev({ type: "CRIADO", toStatus: "ABERTO" }),
      // Crítica → Média com a regra antiga (tempo corrido): abertura + 24h.
      ev({
        type: "PRIORIDADE_ALTERADA",
        actorId: TECH,
        createdAt: at(1),
        fromPriorityId: 1,
        toPriorityId: 3,
        fromDueAt: at(4),
        toDueAt: at(24),
        fromResponseDueAt: at(1),
        toResponseDueAt: at(4),
      }),
    ];
    const media = PRIORITIES.get(3)!;
    const recalculated = deadlinesAtOpening(T0, media);
    const ticket: HistoryTicket = {
      number: "PR-2026-0003",
      status: "ABERTO",
      title: "T",
      description: "D",
      categoryId: 1,
      priorityId: 3,
      requesterId: REQUESTER,
      assigneeId: null,
      openedAt: T0,
      firstResponseAt: at(1),
      responseDueAt: recalculated.responseDueAt,
      dueAt: recalculated.dueAt,
      closedAt: null,
    };
    expect(recalculated.dueAt.getTime()).toBeGreaterThan(at(24).getTime());
    expect(checkTicketHistory(ticket, events, PRIORITIES)).toEqual([]);
    expect(checkTicketHistory({ ...ticket, dueAt: new Date(recalculated.dueAt.getTime() + H) }, events, PRIORITIES)).toContainEqual(
      expect.stringContaining("prazo de resolução"),
    );
  });
});
