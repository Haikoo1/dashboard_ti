import { describe, expect, it } from "vitest";
import { describeTimelineEvent, type TimelineEventInput } from "./timeline";

const AT = new Date("2026-03-10T12:00:00Z");

function ev(over: Partial<TimelineEventInput>): TimelineEventInput {
  return {
    id: 1,
    type: "CRIADO",
    createdAt: AT,
    actorId: 10,
    actorName: "Ana",
    fromStatus: null,
    toStatus: null,
    fromPriorityName: null,
    toPriorityName: null,
    fromAssigneeName: null,
    toAssigneeId: null,
    toAssigneeName: null,
    fromDueAt: null,
    toDueAt: null,
    fromResponseDueAt: null,
    toResponseDueAt: null,
    detail: null,
    notes: null,
    changes: null,
    commentId: null,
    ...over,
  };
}

describe("describeTimelineEvent", () => {
  it("abertura e atribuições", () => {
    expect(describeTimelineEvent(ev({}))).toMatchObject({ kind: "aberto", action: "abriu o PR", actorName: "Ana" });
    expect(describeTimelineEvent(ev({ type: "ATRIBUIDO", toAssigneeId: 10, toAssigneeName: "Ana" }))).toMatchObject({
      kind: "atribuido",
      action: "assumiu o atendimento",
      changes: [],
    });
    expect(
      describeTimelineEvent(ev({ type: "ATRIBUIDO", fromAssigneeName: "Bia", toAssigneeId: 20, toAssigneeName: "Caio" })),
    ).toMatchObject({ action: "atribuiu o PR a Caio", changes: [{ label: "Responsável", from: "Bia", to: "Caio" }] });
    expect(describeTimelineEvent(ev({ type: "ATRIBUIDO", fromAssigneeName: "Bia" }))).toMatchObject({
      kind: "responsavel_removido",
      action: "removeu o responsável (Bia)",
    });
  });

  it("status com motivo, solução, observações e justificativas", () => {
    const pend = describeTimelineEvent(ev({ type: "STATUS_ALTERADO", fromStatus: "EM_ANDAMENTO", toStatus: "PENDENTE", detail: "Aguardando peça" }));
    expect(pend).toMatchObject({
      kind: "status",
      action: "alterou o status de Em andamento para Pendente",
      notes: [{ label: "Motivo da pendência", text: "Aguardando peça" }],
    });
    const done = describeTimelineEvent(
      ev({ type: "STATUS_ALTERADO", fromStatus: "EM_ANDAMENTO", toStatus: "CONCLUIDO", detail: "Fonte trocada", notes: "Garantia" }),
    );
    expect(done).toMatchObject({
      kind: "concluido",
      notes: [
        { label: "Solução aplicada", text: "Fonte trocada" },
        { label: "Observações finais", text: "Garantia" },
      ],
    });
    expect(describeTimelineEvent(ev({ type: "STATUS_ALTERADO", fromStatus: "ABERTO", toStatus: "CANCELADO", detail: "Duplicado" }))).toMatchObject({
      kind: "cancelado",
      notes: [{ label: "Justificativa do cancelamento", text: "Duplicado" }],
    });
    expect(describeTimelineEvent(ev({ type: "STATUS_ALTERADO", fromStatus: "CONCLUIDO", toStatus: "EM_ANDAMENTO", detail: "Voltou" }))).toMatchObject({
      kind: "reaberto",
      action: "reabriu o PR",
      notes: [{ label: "Justificativa da reabertura", text: "Voltou" }],
    });
    // Retomar o atendimento não tem texto obrigatório.
    expect(describeTimelineEvent(ev({ type: "STATUS_ALTERADO", fromStatus: "PENDENTE", toStatus: "EM_ANDAMENTO" })).notes).toEqual([]);
  });

  it("prioridade mostra só os prazos que mudaram", () => {
    const e = describeTimelineEvent(
      ev({
        type: "PRIORIDADE_ALTERADA",
        fromPriorityName: "Média",
        toPriorityName: "Crítica",
        fromDueAt: new Date("2026-03-11T12:00:00Z"),
        toDueAt: new Date("2026-03-10T16:00:00Z"),
        fromResponseDueAt: AT,
        toResponseDueAt: AT,
      }),
    );
    expect(e.action).toBe("alterou a prioridade de Média para Crítica");
    // Horário de Brasília (UTC-3).
    expect(e.changes).toEqual([{ label: "Prazo de resolução", from: "11/03/2026 09:00", to: "10/03/2026 13:00" }]);
  });

  it("edição lista título, categoria e descrição (antes e depois)", () => {
    const e = describeTimelineEvent(
      ev({
        type: "DADOS_ALTERADOS",
        changes: {
          titulo: { de: "Antigo", para: "Novo" },
          descricao: { de: "Texto antigo", para: "Texto novo" },
          categoria: { de: { id: 1, nome: "Hardware" }, para: { id: 2, nome: "Rede" } },
        },
      }),
    );
    expect(e.changes).toEqual([
      { label: "Título", from: "Antigo", to: "Novo" },
      { label: "Categoria", from: "Hardware", to: "Rede" },
      { label: "Descrição", from: "Texto antigo", to: "Texto novo", long: true },
    ]);
    // JSON inesperado não quebra a tela.
    expect(describeTimelineEvent(ev({ type: "DADOS_ALTERADOS", changes: "x" })).changes).toEqual([]);
  });

  it("motivo opcional de transferência e de prioridade aparece como nota", () => {
    expect(
      describeTimelineEvent(ev({ type: "ATRIBUIDO", fromAssigneeName: "Bia", toAssigneeId: 20, toAssigneeName: "Caio", detail: "Férias" })).notes,
    ).toEqual([{ label: "Motivo", text: "Férias" }]);
    expect(describeTimelineEvent(ev({ type: "PRIORIDADE_ALTERADA", fromPriorityName: "Baixa", toPriorityName: "Alta", detail: "Impacto" })).notes).toEqual([
      { label: "Motivo", text: "Impacto" },
    ]);
    expect(describeTimelineEvent(ev({ type: "ATRIBUIDO", toAssigneeId: 10, toAssigneeName: "Ana" })).notes).toEqual([]);
  });

  it("comentário aponta para o comentário", () => {
    expect(describeTimelineEvent(ev({ type: "COMENTARIO", commentId: 7 }))).toMatchObject({ kind: "comentario", commentId: 7 });
  });
});
