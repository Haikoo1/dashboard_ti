"use server";

// Server Actions dos PRs. Toda a validação e as regras ficam no service;
// aqui só se identifica o usuário atual e se traduz o resultado para a tela.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { TicketError } from "./domain/rules";
import {
  addComment,
  assignTicket,
  cancelTicket,
  changeTicketPriority,
  changeTicketStatus,
  concludeTicket,
  createTicket,
  editTicket,
  reopenTicket,
} from "./service/ticket-service";

export type TicketFormResult = {
  ok: boolean;
  message: string;
  field?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado após um erro. */
  values?: Record<string, string>;
};

type Result = TicketFormResult;

export async function createTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  const values = formValues(form);
  const actor = await getCurrentUser();
  if (!actor) {
    return { ok: false, message: "Escolha o usuário atual (canto superior direito) antes de abrir um PR.", values };
  }

  let number: string;
  try {
    const ticket = await createTicket(db, actor.id, {
      title: values.title ?? "",
      description: values.description ?? "",
      // Solicitantes só abrem PRs em seu nome (o service também confere).
      requesterId: actor.role === "SOLICITANTE" ? actor.id : (values.requesterId as never),
      categoryId: values.categoryId as never,
      priorityId: values.priorityId as never,
      assigneeId: values.assigneeId ? (values.assigneeId as never) : null,
      printerId: values.printerId ? (values.printerId as never) : null,
    });
    number = ticket.number;
  } catch (e) {
    if (e instanceof TicketError) return { ok: false, message: e.message, field: e.field, values };
    console.error(e);
    return { ok: false, message: "Não foi possível abrir o PR. Tente novamente.", values };
  }
  // Fora do try: redirect() funciona lançando uma exceção especial do Next.js.
  redirect(`/prs/${number}?criado=1`);
}

// ---------------------------------------------------------------------------
// Ações sobre um PR existente (página de detalhes)
// Todo formulário envia "ticketId" e "expectedUpdatedAt" (versão que a tela
// tinha): se outra pessoa alterou o PR nesse meio-tempo, a alteração é recusada.
// ---------------------------------------------------------------------------

export async function assignTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "assigneeId", async (actorId, v) => {
    const assigneeId = v.assigneeId ? Number(v.assigneeId) : null;
    await assignTicket(db, actorId, { ticketId: ticketId(v), assigneeId, reason: v.reason, expectedUpdatedAt: expected(v) });
    return assigneeId === null ? "Responsável removido." : "Responsável atualizado.";
  });
}

export async function startTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, undefined, async (actorId, v) => {
    await changeTicketStatus(db, actorId, { ticketId: ticketId(v), to: "EM_ANDAMENTO", expectedUpdatedAt: expected(v) });
    return "Atendimento em andamento.";
  });
}

export async function pendingTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "detail", async (actorId, v) => {
    await changeTicketStatus(db, actorId, { ticketId: ticketId(v), to: "PENDENTE", detail: v.detail, expectedUpdatedAt: expected(v) });
    return "PR marcado como pendente.";
  });
}

export async function concludeTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "solution", async (actorId, v) => {
    if (v.confirm !== "on") throw new TicketError("DADOS_INVALIDOS", "Confirme que o problema foi resolvido.", "confirm");
    await concludeTicket(db, actorId, { ticketId: ticketId(v), solution: v.solution ?? "", notes: v.notes, expectedUpdatedAt: expected(v) });
    return "PR concluído.";
  });
}

export async function cancelTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "reason", async (actorId, v) => {
    if (v.confirm !== "on") throw new TicketError("DADOS_INVALIDOS", "Confirme o cancelamento do PR.", "confirm");
    await cancelTicket(db, actorId, { ticketId: ticketId(v), reason: v.reason ?? "", expectedUpdatedAt: expected(v) });
    return "PR cancelado.";
  });
}

export async function reopenTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "reason", async (actorId, v) => {
    await reopenTicket(db, actorId, { ticketId: ticketId(v), reason: v.reason ?? "", expectedUpdatedAt: expected(v) });
    return "PR reaberto.";
  });
}

export async function changePriorityAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "priorityId", async (actorId, v) => {
    if (!v.priorityId) throw new TicketError("DADOS_INVALIDOS", "Escolha a nova prioridade.", "priorityId");
    await changeTicketPriority(db, actorId, {
      ticketId: ticketId(v),
      priorityId: Number(v.priorityId),
      reason: v.reason,
      expectedUpdatedAt: expected(v),
    });
    return "Prioridade alterada e prazos recalculados.";
  });
}

export async function editTicketAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, undefined, async (actorId, v) => {
    await editTicket(db, actorId, {
      ticketId: ticketId(v),
      title: v.title ?? "",
      description: v.description ?? "",
      categoryId: v.categoryId as never,
      // Campo ausente não mexe no vínculo; vazio remove.
      printerId: v.printerId === undefined ? undefined : v.printerId ? Number(v.printerId) : null,
      expectedUpdatedAt: expected(v),
    });
    return "Informações do PR atualizadas.";
  });
}

export async function addCommentAction(_prev: Result | null, form: FormData): Promise<Result> {
  return run(form, "body", async (actorId, v) => {
    await addComment(db, actorId, { ticketId: ticketId(v), body: v.body ?? "" });
    return "Comentário adicionado.";
  });
}

/**
 * Executa a operação com o usuário atual, atualiza a página e converte erros
 * de regra em mensagens. "mainField" é o campo destacado quando o erro de
 * validação não indica um campo (ex.: texto obrigatório vazio).
 */
async function run(
  form: FormData,
  mainField: string | undefined,
  operation: (actorId: number, values: Record<string, string>) => Promise<string>,
): Promise<Result> {
  const values = formValues(form);
  const actor = await getCurrentUser();
  if (!actor) return { ok: false, message: "Escolha o usuário atual (canto superior direito) antes de continuar.", values };
  try {
    const message = await operation(actor.id, values);
    refresh();
    return { ok: true, message };
  } catch (e) {
    if (e instanceof TicketError) {
      const field = e.field ?? (e.code === "DADOS_INVALIDOS" ? mainField : undefined);
      // Se o PR mudou desde que a tela foi aberta, a página é atualizada para mostrar a versão atual.
      if (e.code === "CONFLITO" || e.code === "PR_ENCERRADO" || e.code === "TRANSICAO_INVALIDA") refresh();
      const message =
        e.code === "CONFLITO"
          ? "Este PR foi alterado por outra pessoa enquanto você o editava. A página já mostra a versão atual: confira e envie novamente."
          : e.message;
      return { ok: false, message, field, values };
    }
    console.error(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values };
  }
}

function ticketId(v: Record<string, string>): number {
  const id = Number(v.ticketId);
  if (!Number.isInteger(id) || id <= 0) throw new TicketError("NAO_ENCONTRADO", "PR não encontrado.");
  return id;
}

function expected(v: Record<string, string>): Date | undefined {
  const d = v.expectedUpdatedAt ? new Date(v.expectedUpdatedAt) : null;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
}

function formValues(form: FormData): Record<string, string> {
  return Object.fromEntries(
    [...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string"),
  ) as Record<string, string>;
}
