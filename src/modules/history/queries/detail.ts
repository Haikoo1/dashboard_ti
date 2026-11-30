// Detalhe histórico de um PR (somente leitura): reaproveita a consulta de
// detalhes do módulo de PRs e acrescenta a trajetória derivada dos eventos.
import type { PrismaClient } from "@/generated/prisma/client";
import type { UserRole } from "@/generated/prisma/enums";
import { getTicketDetail, type TicketDetail } from "@/modules/tickets/queries/detail";
import {
  buildAssignmentHistory,
  buildOutcome,
  buildPriorityHistory,
  type AssignmentHistory,
  type Outcome,
  type PriorityHistory,
  type TrajectoryEvent,
} from "../domain/trajectory";

type Db = PrismaClient;

export type TicketHistory = {
  detail: TicketDetail;
  assignments: AssignmentHistory;
  priorities: PriorityHistory;
  outcome: Outcome;
  /** Tempo de resolução: da abertura até a conclusão atual (só PRs concluídos). */
  resolutionMinutes: number | null;
};

export async function getTicketHistory(
  db: Db,
  number: string,
  now: Date,
  viewer: { role: UserRole } | null,
): Promise<TicketHistory | null> {
  const detail = await getTicketDetail(db, number, now, viewer);
  if (!detail) return null;

  const user = { select: { id: true, name: true } } as const;
  const priority = { select: { name: true, level: true, color: true } } as const;
  const rows = await db.ticketEvent.findMany({
    where: { ticketId: detail.id, type: { in: ["ATRIBUIDO", "PRIORIDADE_ALTERADA", "STATUS_ALTERADO"] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { actor: user, fromAssignee: user, toAssignee: user, fromPriority: priority, toPriority: priority },
  });
  const events: TrajectoryEvent[] = rows.map((e) => ({
    id: e.id,
    type: e.type,
    createdAt: e.createdAt,
    actorName: e.actor.name,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    fromAssignee: e.fromAssignee,
    toAssignee: e.toAssignee,
    fromPriority: e.fromPriority,
    toPriority: e.toPriority,
    fromDueAt: e.fromDueAt,
    toDueAt: e.toDueAt,
    fromResponseDueAt: e.fromResponseDueAt,
    toResponseDueAt: e.toResponseDueAt,
    detail: e.detail,
    notes: e.notes,
  }));

  const end = detail.closedAt ?? now;
  return {
    detail,
    assignments: buildAssignmentHistory(events, end, detail.closedAt !== null),
    priorities: buildPriorityHistory(events, { priority: detail.priority, dueAt: detail.dueAt, responseDueAt: detail.responseDueAt }),
    outcome: buildOutcome(events, now, detail.status),
    resolutionMinutes:
      detail.status === "CONCLUIDO" && detail.closedAt
        ? Math.round((detail.closedAt.getTime() - detail.openedAt.getTime()) / 60_000)
        : null,
  };
}
