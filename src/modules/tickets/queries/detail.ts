// Consulta da página de detalhes de um PR (somente leitura).
// Junta o PR, o atendimento, os comentários e a linha do tempo completa,
// com as mesmas regras de prazo do restante do sistema (domain/sla.ts).
import type { PrismaClient } from "@/generated/prisma/client";
import type { CommentVisibility, PrinterStatus, TicketStatus, UserRole } from "@/generated/prisma/enums";
import { isStaff } from "../domain/rules";
import { resolutionSlaState, responseSlaState, type ResponseSlaState, type SlaState } from "../domain/sla";
import { describeTimelineEvent, type TimelineEntry } from "../domain/timeline";
import { CRITICAL_LEVEL } from "./list";

type Db = PrismaClient;

/** Formato aceito no endereço: PR-AAAA-NNNN (maiúsculas ou minúsculas). */
const NUMBER_PATTERN = /^PR-\d{4}-\d{4,}$/;

/** Normaliza o número vindo do endereço; null se não tiver o formato de um PR. */
export function parseTicketNumber(raw: string): string | null {
  const value = raw.trim().toUpperCase();
  return NUMBER_PATTERN.test(value) ? value : null;
}

export type TicketComment = {
  id: number;
  body: string;
  createdAt: Date;
  visibility: CommentVisibility;
  author: { id: number; name: string; role: UserRole };
  /** Escrito pelo próprio solicitante do PR (e não pela equipe de TI). */
  byRequester: boolean;
};

export type TicketDetail = {
  id: number;
  number: string;
  title: string;
  description: string;
  status: TicketStatus;
  critical: boolean;
  priority: { name: string; color: string; level: number; responseSlaMinutes: number; resolutionSlaMinutes: number };
  category: string;
  categoryId: number;
  priorityId: number;
  /** Impressora vinculada, com o cadastro atual (sem dados de rede). */
  printer: { id: number; name: string; status: PrinterStatus; location: string | null; room: string | null; sector: { name: string } } | null;
  /** Setor registrado na abertura (fato histórico, não muda com o cadastro). */
  sector: string;
  requester: { id: number; name: string; email: string; active: boolean };
  assignee: { id: number; name: string; email: string } | null;
  /** Quando o responsável atual foi atribuído. */
  assignedAt: Date | null;
  openedAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  firstResponseAt: Date | null;
  responseDueAt: Date;
  dueAt: Date;
  /** Tempo desde a abertura até agora (ou até o encerramento). */
  elapsedMinutes: number;
  resolutionSla: SlaState;
  responseSla: ResponseSlaState;
  /** Texto que explica o status atual (motivo da pendência, solução, justificativa). */
  statusNote: { status: TicketStatus; detail: string; notes: string | null; at: Date; actorName: string } | null;
  comments: TicketComment[];
  timeline: TimelineEntry[];
};

/**
 * Detalhes de um PR pelo número. Comentários internos só aparecem para a
 * equipe de TI (técnicos e administradores).
 */
export async function getTicketDetail(
  db: Db,
  number: string,
  now: Date,
  viewer: { role: UserRole } | null,
): Promise<TicketDetail | null> {
  const ticket = await db.ticket.findUnique({
    where: { number },
    select: {
      id: true,
      number: true,
      title: true,
      description: true,
      status: true,
      openedAt: true,
      updatedAt: true,
      closedAt: true,
      firstResponseAt: true,
      responseDueAt: true,
      dueAt: true,
      assigneeId: true,
      requesterId: true,
      categoryId: true,
      priorityId: true,
      priority: { select: { name: true, color: true, level: true, responseSlaMinutes: true, resolutionSlaMinutes: true } },
      category: { select: { name: true } },
      sector: { select: { name: true } },
      printer: { select: { id: true, name: true, status: true, location: true, room: true, sector: { select: { name: true } } } },
      requester: { select: { id: true, name: true, email: true, active: true } },
      assignee: { select: { id: true, name: true, email: true } },
    },
  });
  if (!ticket) return null;

  const user = { select: { name: true } } as const;
  const [events, comments] = await Promise.all([
    db.ticketEvent.findMany({
      where: { ticketId: ticket.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: {
        actor: user,
        fromPriority: user,
        toPriority: user,
        fromAssignee: user,
        toAssignee: user,
        comment: { select: { visibility: true } },
      },
    }),
    db.ticketComment.findMany({
      where: { ticketId: ticket.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, body: true, createdAt: true, visibility: true, author: { select: { id: true, name: true, role: true } } },
    }),
  ]);

  const showInternal = viewer !== null && isStaff(viewer.role);
  const visibleEvents = events.filter((e) => showInternal || e.comment?.visibility !== "INTERNO");

  const assignedAt = ticket.assigneeId
    ? (events.findLast((e) => e.type === "ATRIBUIDO" && e.toAssigneeId === ticket.assigneeId)?.createdAt ?? null)
    : null;

  // A explicação do status atual é a do último evento que levou o PR a ele.
  const lastStatusEvent = events.findLast((e) => e.type === "STATUS_ALTERADO" && e.toStatus === ticket.status);
  const statusNote =
    lastStatusEvent?.detail && (ticket.status === "PENDENTE" || ticket.status === "CONCLUIDO" || ticket.status === "CANCELADO")
      ? {
          status: ticket.status,
          detail: lastStatusEvent.detail,
          notes: lastStatusEvent.notes,
          at: lastStatusEvent.createdAt,
          actorName: lastStatusEvent.actor.name,
        }
      : null;

  const end = ticket.closedAt ?? now;

  return {
    id: ticket.id,
    number: ticket.number,
    title: ticket.title,
    description: ticket.description,
    status: ticket.status,
    critical: ticket.priority.level === CRITICAL_LEVEL,
    priority: ticket.priority,
    category: ticket.category.name,
    categoryId: ticket.categoryId,
    priorityId: ticket.priorityId,
    sector: ticket.sector.name,
    printer: ticket.printer,
    requester: ticket.requester,
    assignee: ticket.assignee,
    assignedAt,
    openedAt: ticket.openedAt,
    updatedAt: ticket.updatedAt,
    closedAt: ticket.closedAt,
    firstResponseAt: ticket.firstResponseAt,
    responseDueAt: ticket.responseDueAt,
    dueAt: ticket.dueAt,
    elapsedMinutes: Math.max(0, Math.floor((end.getTime() - ticket.openedAt.getTime()) / 60_000)),
    resolutionSla: resolutionSlaState(ticket, now),
    responseSla: responseSlaState(ticket, now),
    statusNote,
    comments: comments
      .filter((c) => showInternal || c.visibility !== "INTERNO")
      .map((c) => ({ ...c, byRequester: c.author.id === ticket.requesterId })),
    timeline: visibleEvents.map((e) =>
      describeTimelineEvent({
        id: e.id,
        type: e.type,
        createdAt: e.createdAt,
        actorId: e.actorId,
        actorName: e.actor.name,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        fromPriorityName: e.fromPriority?.name ?? null,
        toPriorityName: e.toPriority?.name ?? null,
        fromAssigneeName: e.fromAssignee?.name ?? null,
        toAssigneeId: e.toAssigneeId,
        toAssigneeName: e.toAssignee?.name ?? null,
        fromDueAt: e.fromDueAt,
        toDueAt: e.toDueAt,
        fromResponseDueAt: e.fromResponseDueAt,
        toResponseDueAt: e.toResponseDueAt,
        detail: e.detail,
        notes: e.notes,
        changes: e.changes,
        commentId: e.commentId,
      }),
    ),
  };
}
