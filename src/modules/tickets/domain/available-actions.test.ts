import { describe, expect, it } from "vitest";
import { availableActions } from "./available-actions";

const NOW = new Date("2026-03-20T12:00:00Z");
const DAY = 24 * 60 * 60_000;
const tech = { id: 2, role: "TECNICO" as const };
const requester = { id: 5, role: "SOLICITANTE" as const };

function ticket(over: Partial<Parameters<typeof availableActions>[0]> = {}) {
  return { status: "ABERTO" as const, closedAt: null, assigneeId: null, ...over };
}

describe("availableActions", () => {
  it("sem usuário escolhido, nenhuma ação", () => {
    const a = availableActions(ticket(), null, NOW);
    expect(Object.values(a).every((v) => v === false || v === null)).toBe(true);
  });

  it("quem não é da equipe não tem ação nenhuma", () => {
    expect(Object.values(availableActions(ticket(), requester, NOW)).every((v) => v === false || v === null)).toBe(true);
  });

  it("aberto sem responsável: iniciar, pendência, concluir (assume sozinho) e cancelar", () => {
    expect(availableActions(ticket(), tech, NOW)).toMatchObject({
      start: true,
      pending: true,
      conclude: true,
      cancel: true,
      priority: true,
      edit: true,
      reopen: false,
      comment: true,
    });
  });

  it("em andamento: não inicia de novo", () => {
    expect(availableActions(ticket({ status: "EM_ANDAMENTO", assigneeId: 2 }), tech, NOW)).toMatchObject({
      start: false,
      pending: true,
      conclude: true,
    });
  });

  it("pendente: retomar", () => {
    expect(availableActions(ticket({ status: "PENDENTE", assigneeId: 2 }), tech, NOW)).toMatchObject({ start: true, pending: false });
  });

  it("concluído: só reabrir (até 30 dias) e comentar", () => {
    const recent = availableActions(ticket({ status: "CONCLUIDO", assigneeId: 2, closedAt: new Date(NOW.getTime() - 5 * DAY) }), tech, NOW);
    expect(recent).toMatchObject({ reopen: true, reopenBlocked: null, comment: true, edit: false, cancel: false });
    const old = availableActions(ticket({ status: "CONCLUIDO", assigneeId: 2, closedAt: new Date(NOW.getTime() - 31 * DAY) }), tech, NOW);
    expect(old).toMatchObject({ reopen: false, reopenBlocked: expect.stringContaining("30 dias") });
  });

  it("cancelado: só comentar", () => {
    expect(availableActions(ticket({ status: "CANCELADO", closedAt: NOW }), tech, NOW)).toMatchObject({
      reopen: false,
      reopenBlocked: null,
      comment: true,
      edit: false,
    });
  });
});
