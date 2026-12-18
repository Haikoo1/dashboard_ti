// Quais ações a tela oferece para um PR, conforme o status e o papel de quem usa.
// É só para a interface (esconder o que não se aplica): as mesmas regras são
// conferidas de novo no service, que é quem decide de verdade.
import type { TicketStatus, UserRole } from "@/generated/prisma/enums";
import { canReopen, canTransition, isClosed, isStaff } from "./rules";

export type TicketActions = {
  /** Iniciar ou retomar o atendimento (vai para "Em andamento"). */
  start: boolean;
  /** Colocar como pendente (com motivo). */
  pending: boolean;
  conclude: boolean;
  cancel: boolean;
  reopen: boolean;
  /** Por que reabrir está indisponível (ex.: prazo de 30 dias encerrado). */
  reopenBlocked: string | null;
  priority: boolean;
  edit: boolean;
  comment: boolean;
};

const NONE: TicketActions = {
  start: false,
  pending: false,
  conclude: false,
  cancel: false,
  reopen: false,
  reopenBlocked: null,
  priority: false,
  edit: false,
  comment: false,
};

export function availableActions(
  ticket: { status: TicketStatus; closedAt: Date | null; assigneeId: number | null },
  viewer: { role: UserRole } | null,
  now: Date,
): TicketActions {
  if (!viewer) return NONE;
  if (!isStaff(viewer.role)) return NONE;
  const comment = true;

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

  return {
    ...NONE,
    comment,
    start: canTransition(ticket.status, "EM_ANDAMENTO"),
    pending: canTransition(ticket.status, "PENDENTE"),
    conclude: true,
    cancel: true,
    priority: true,
    edit: true,
  };
}
