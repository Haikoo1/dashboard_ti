// Trajetória de um PR, derivada SOMENTE dos eventos registrados (pr_eventos):
// responsáveis, prioridades e prazos, pendências e resultado do atendimento.
// Nada é suposto a partir do estado atual; prazos são os valores gravados nos
// eventos (nunca recalculados). Funções puras: a consulta resolve os nomes antes.
import type { TicketEventType, TicketStatus } from "@/generated/prisma/enums";

export type TrajectoryEvent = {
  id: number;
  type: TicketEventType;
  createdAt: Date;
  actorName: string;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  fromAssignee: { id: number; name: string } | null;
  toAssignee: { id: number; name: string } | null;
  fromPriority: { name: string; level: number; color: string } | null;
  toPriority: { name: string; level: number; color: string } | null;
  fromDueAt: Date | null;
  toDueAt: Date | null;
  fromResponseDueAt: Date | null;
  toResponseDueAt: Date | null;
  detail: string | null;
  notes: string | null;
};

const MINUTE = 60_000;
const minutesBetween = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / MINUTE));

// ---------------------------------------------------------------------------
// Responsáveis
// ---------------------------------------------------------------------------

export type AssignmentKind = "inicial" | "transferencia" | "remocao" | "atribuicao";

export const ASSIGNMENT_KIND_LABEL: Record<AssignmentKind, string> = {
  inicial: "Atribuição inicial",
  transferencia: "Transferência",
  remocao: "Responsável removido",
  atribuicao: "Nova atribuição",
};

export type AssignmentEntry = {
  id: number;
  at: Date;
  kind: AssignmentKind;
  actorName: string;
  from: string | null;
  to: string | null;
  reason: string | null;
};

/** Período em que alguém foi o responsável: da atribuição até a troca (ou o encerramento/agora). */
export type AssignmentStint = { name: string; from: Date; to: Date; minutes: number; ongoing: boolean };

export type AssignmentHistory = {
  entries: AssignmentEntry[];
  stints: AssignmentStint[];
  initial: string | null;
  /** Responsável atual; se removido, o último registrado. */
  last: string | null;
  /** Trocas de um responsável por outro. */
  transfers: number;
};

/**
 * @param end fim do último período: o encerramento do PR ou, se ainda em
 *   atendimento, o momento da consulta.
 */
export function buildAssignmentHistory(events: TrajectoryEvent[], end: Date, closed: boolean): AssignmentHistory {
  const assignments = events.filter((e) => e.type === "ATRIBUIDO");
  let seenAny = false;
  const entries: AssignmentEntry[] = assignments.map((e) => {
    const from = e.fromAssignee?.name ?? null;
    const to = e.toAssignee?.name ?? null;
    let kind: AssignmentKind;
    if (to === null) kind = "remocao";
    else if (from !== null) kind = "transferencia";
    else kind = seenAny ? "atribuicao" : "inicial";
    if (to !== null) seenAny = true;
    return { id: e.id, at: e.createdAt, kind, actorName: e.actorName, from, to, reason: e.detail };
  });

  const stints: AssignmentStint[] = [];
  assignments.forEach((e, i) => {
    if (!e.toAssignee) return;
    const next = assignments[i + 1];
    const to = next ? next.createdAt : end;
    stints.push({ name: e.toAssignee.name, from: e.createdAt, to, minutes: minutesBetween(e.createdAt, to), ongoing: !next && !closed });
  });

  const named = entries.filter((x) => x.to !== null);
  return {
    entries,
    stints,
    initial: named[0]?.to ?? null,
    last: named.at(-1)?.to ?? null,
    transfers: entries.filter((x) => x.kind === "transferencia").length,
  };
}

// ---------------------------------------------------------------------------
// Prioridades e prazos (SLA)
// ---------------------------------------------------------------------------

export type PriorityChange = {
  id: number;
  at: Date;
  actorName: string;
  from: { name: string; level: number; color: string };
  to: { name: string; level: number; color: string };
  /** Nível menor = mais urgente. */
  direction: "mais_urgente" | "menos_urgente";
  fromDueAt: Date | null;
  toDueAt: Date | null;
  fromResponseDueAt: Date | null;
  toResponseDueAt: Date | null;
  reason: string | null;
};

export type PriorityHistory = {
  original: { name: string; level: number; color: string };
  /** Prazos definidos na abertura (antes de qualquer mudança de prioridade). */
  originalDueAt: Date;
  originalResponseDueAt: Date;
  changes: PriorityChange[];
};

export function buildPriorityHistory(
  events: TrajectoryEvent[],
  current: { priority: { name: string; level: number; color: string }; dueAt: Date; responseDueAt: Date },
): PriorityHistory {
  const raw = events.filter((e) => e.type === "PRIORIDADE_ALTERADA" && e.fromPriority && e.toPriority);
  const first = raw[0];
  return {
    original: first?.fromPriority ?? current.priority,
    originalDueAt: first?.fromDueAt ?? current.dueAt,
    originalResponseDueAt: first?.fromResponseDueAt ?? current.responseDueAt,
    changes: raw.map((e) => ({
      id: e.id,
      at: e.createdAt,
      actorName: e.actorName,
      from: e.fromPriority!,
      to: e.toPriority!,
      direction: e.toPriority!.level < e.fromPriority!.level ? "mais_urgente" : "menos_urgente",
      fromDueAt: e.fromDueAt,
      toDueAt: e.toDueAt,
      fromResponseDueAt: e.fromResponseDueAt,
      toResponseDueAt: e.toResponseDueAt,
      reason: e.detail,
    })),
  };
}

// ---------------------------------------------------------------------------
// Resultado: pendências, conclusões, cancelamento e reaberturas
// ---------------------------------------------------------------------------

export type OutcomeEntry = {
  id: number;
  kind: "pendencia" | "conclusao" | "cancelamento" | "reabertura";
  at: Date;
  actorName: string;
  /** Motivo, solução ou justificativa registrados. */
  text: string | null;
  /** Observações finais (só nas conclusões). */
  notes: string | null;
  /** Pendência: quando foi retomada (null = ainda pendente). */
  endedAt?: Date | null;
};

export type Outcome = {
  entries: OutcomeEntry[];
  /** Tempo total em que o PR ficou pendente (até agora, se ainda estiver). */
  pendingMinutes: number;
  /** Encerramento atual (conclusão ou cancelamento), se o PR está encerrado. */
  closure: OutcomeEntry | null;
};

export function buildOutcome(events: TrajectoryEvent[], now: Date, status: TicketStatus): Outcome {
  const entries: OutcomeEntry[] = [];
  let pendingMinutes = 0;
  let openPending: OutcomeEntry | null = null;

  for (const e of events) {
    if (e.type !== "STATUS_ALTERADO" || !e.toStatus) continue;
    if (openPending && e.toStatus !== "PENDENTE") {
      openPending.endedAt = e.createdAt;
      pendingMinutes += minutesBetween(openPending.at, e.createdAt);
      openPending = null;
    }
    const base = { id: e.id, at: e.createdAt, actorName: e.actorName, text: e.detail, notes: null };
    if (e.fromStatus === "CONCLUIDO") entries.push({ ...base, kind: "reabertura" });
    else if (e.toStatus === "PENDENTE") {
      openPending = { ...base, kind: "pendencia", endedAt: null };
      entries.push(openPending);
    } else if (e.toStatus === "CONCLUIDO") entries.push({ ...base, kind: "conclusao", notes: e.notes });
    else if (e.toStatus === "CANCELADO") entries.push({ ...base, kind: "cancelamento" });
  }
  if (openPending) pendingMinutes += minutesBetween(openPending.at, now);

  const closed = status === "CONCLUIDO" || status === "CANCELADO";
  const last = entries.findLast((x) => x.kind === "conclusao" || x.kind === "cancelamento") ?? null;
  return { entries, pendingMinutes, closure: closed ? last : null };
}
