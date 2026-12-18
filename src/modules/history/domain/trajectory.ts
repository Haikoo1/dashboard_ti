// Trajetória de um PR, derivada SOMENTE dos eventos registrados (pr_eventos):
// prioridades e prazos, pendências e resultado do atendimento.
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
