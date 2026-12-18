import { describe, expect, it } from "vitest";
import { parseHistoryTab, parseOrigin } from "./navigation";
import { buildOutcome, buildPriorityHistory, type TrajectoryEvent } from "./trajectory";

const H = 60 * 60_000;
const T0 = new Date("2026-03-10T12:00:00Z");
const at = (h: number) => new Date(T0.getTime() + h * H);
const ALTA = { name: "Alta", level: 2, color: "#f97316" };
const CRITICA = { name: "Crítica", level: 1, color: "#ef4444" };
const BAIXA = { name: "Baixa", level: 4, color: "#6b7280" };

let id = 0;
function ev(over: Partial<TrajectoryEvent>): TrajectoryEvent {
  id += 1;
  return {
    id,
    type: "STATUS_ALTERADO",
    createdAt: T0,
    actorName: "Ator",
    fromStatus: null,
    toStatus: null,
    fromPriority: null,
    toPriority: null,
    fromDueAt: null,
    toDueAt: null,
    fromResponseDueAt: null,
    toResponseDueAt: null,
    detail: null,
    notes: null,
    ...over,
  };
}

describe("histórico de prioridades", () => {
  it("prioridade e prazos originais vêm da primeira alteração; prazos são os gravados", () => {
    const events = [
      ev({ type: "PRIORIDADE_ALTERADA", createdAt: at(1), fromPriority: ALTA, toPriority: CRITICA, fromDueAt: at(8), toDueAt: at(5), fromResponseDueAt: at(2), toResponseDueAt: at(2), detail: "Setor parado" }),
      ev({ type: "PRIORIDADE_ALTERADA", createdAt: at(3), fromPriority: CRITICA, toPriority: BAIXA, fromDueAt: at(5), toDueAt: at(72), fromResponseDueAt: at(2), toResponseDueAt: at(2) }),
    ];
    const h = buildPriorityHistory(events, { priority: BAIXA, dueAt: at(72), responseDueAt: at(2) });
    expect(h.original).toEqual(ALTA);
    expect(h.originalDueAt).toEqual(at(8));
    expect(h.changes.map((c) => [c.from.name, c.to.name, c.direction, c.toDueAt, c.reason])).toEqual([
      ["Alta", "Crítica", "mais_urgente", at(5), "Setor parado"],
      ["Crítica", "Baixa", "menos_urgente", at(72), null],
    ]);
  });

  it("sem alterações: original = atual", () => {
    const h = buildPriorityHistory([], { priority: ALTA, dueAt: at(8), responseDueAt: at(2) });
    expect(h).toEqual({ original: ALTA, originalDueAt: at(8), originalResponseDueAt: at(2), changes: [] });
  });
});

describe("resultado do atendimento", () => {
  it("pendências (com tempo), conclusão, reabertura e encerramento atual", () => {
    const s = (from: string, to: string, h: number, detail: string | null = null, notes: string | null = null) =>
      ev({ type: "STATUS_ALTERADO", createdAt: at(h), fromStatus: from as never, toStatus: to as never, detail, notes });
    const events = [
      s("ABERTO", "EM_ANDAMENTO", 1),
      s("EM_ANDAMENTO", "PENDENTE", 2, "Peça"),
      s("PENDENTE", "EM_ANDAMENTO", 5),
      s("EM_ANDAMENTO", "CONCLUIDO", 6, "Trocada", "Garantia"),
      s("CONCLUIDO", "EM_ANDAMENTO", 20, "Voltou"),
      s("EM_ANDAMENTO", "PENDENTE", 21, "Fornecedor"),
    ];
    const o = buildOutcome(events, at(25), "PENDENTE");
    expect(o.entries.map((e) => [e.kind, e.text])).toEqual([
      ["pendencia", "Peça"],
      ["conclusao", "Trocada"],
      ["reabertura", "Voltou"],
      ["pendencia", "Fornecedor"],
    ]);
    expect(o.entries[0].endedAt).toEqual(at(5));
    expect(o.entries[3].endedAt).toBeNull();
    expect(o.pendingMinutes).toBe(3 * 60 + 4 * 60); // 3h + 4h (até agora)
    expect(o.closure).toBeNull(); // ainda não encerrado

    const done = buildOutcome([...events, s("PENDENTE", "CONCLUIDO", 30, "Peça nova", null)], at(40), "CONCLUIDO");
    expect(done.closure).toMatchObject({ kind: "conclusao", text: "Peça nova", at: at(30) });
    expect(done.pendingMinutes).toBe(3 * 60 + 9 * 60);
  });

  it("cancelamento é o encerramento", () => {
    const o = buildOutcome([ev({ type: "STATUS_ALTERADO", createdAt: at(1), fromStatus: "ABERTO", toStatus: "CANCELADO", detail: "Duplicado" })], at(2), "CANCELADO");
    expect(o.closure).toMatchObject({ kind: "cancelamento", text: "Duplicado" });
  });
});

describe("navegação do detalhe histórico", () => {
  it("aba válida ou resumo", () => {
    expect(parseHistoryTab("responsaveis")).toBe("resumo"); // aba removida
    expect(parseHistoryTab("xyz")).toBe("resumo");
    expect(parseHistoryTab(undefined)).toBe("resumo");
  });
  it("origem só aceita áreas do Histórico", () => {
    expect(parseOrigin("/historico?status=encerrados&pagina=2")).toBe("/historico?status=encerrados&pagina=2");
    expect(parseOrigin("/historico/solucoes?busca=vpn")).toBe("/historico/solucoes?busca=vpn");
    expect(parseOrigin("/historico")).toBe("/historico");
    expect(parseOrigin("https://exemplo.com")).toBe("");
    expect(parseOrigin("//exemplo.com/historico")).toBe("");
    expect(parseOrigin("/historico?a=1//exemplo.com")).toBe("");
    expect(parseOrigin("/historico?a=1#x")).toBe("");
    expect(parseOrigin("/configuracoes/usuarios")).toBe("");
    expect(parseOrigin("/historico/PR-2026-0001")).toBe("");
    expect(parseOrigin(undefined)).toBe("");
  });
});
