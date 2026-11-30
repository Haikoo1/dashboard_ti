// Quais ações a tela oferece para um PR, conforme o status e o papel de quem usa.
// É só para a interface (esconder o que não se aplica): as mesmas regras são
// conferidas de novo no service, que é quem decide de verdade.
import type { TicketStatus, UserRole } from "@/generated/prisma/enums";
import { canReopen, canTransition, isClosed, isStaff } from "./rules";

export type TicketActions = {
  /** Atribuir ou trocar o responsável. */
  assign: boolean;
  /** Remover o responsável (não permitido durante o atendimento). */
  unassign: boolean;
  /** Iniciar ou retomar o atendimento (vai para "Em andamento"). */
  start: boolean;
  /** Colocar como pendente (com motivo). */
  pending: boolean;
  conclude: boolean;
  /** Por que concluir está indisponível (ex.: sem responsável). */
  concludeBlocked: string | null;
  cancel: boolean;
  reopen: boolean;
  /** Por que reabrir está indisponível (ex.: prazo de 30 dias encerrado). */
  reopenBlocked: string | null;
  priority: boolean;
  edit: boolean;
  comment: boolean;
};

const NONE: TicketActions = {
  assign: false,
  unassign: false,
  start: false,
  pending: false,
  conclude: false,
  concludeBlocked: null,
  cancel: false,
  reopen: false,
  reopenBlocked: null,
  priority: false,
  edit: false,
  comment: false,
};

export function availableActions(
  ticket: { status: TicketStatus; closedAt: Date | null; assigneeId: number | null; requesterId: number },
  viewer: { id: number; role: UserRole } | null,
  now: Date,
): TicketActions {
  if (!viewer) return NONE;
  const comment = isStaff(viewer.role) || viewer.id === ticket.requesterId;
  if (!isStaff(viewer.role)) return { ...NONE, comment };

  if (isClosed(ticket.status)) {
    const reopen = canReopen(ticket, now);
    return {
      ...NONE,
      comment,
      reopen,
      reopenBlocked:
        ticket.status === "CONCLUIDO" && !reopen ? "O prazo de 30 dias para reabrir terminou. Abra um novo PR." : null,
    };
  }

  const hasAssignee = ticket.assigneeId !== null;
  return {
    ...NONE,
    comment,
    assign: true,
    unassign: hasAssignee && ticket.status !== "EM_ANDAMENTO",
    start: canTransition(ticket.status, "EM_ANDAMENTO"),
    pending: canTransition(ticket.status, "PENDENTE"),
    conclude: hasAssignee,
    concludeBlocked: hasAssignee ? null : "Defina um responsável antes de concluir.",
    cancel: true,
    priority: true,
    edit: true,
  };
}
