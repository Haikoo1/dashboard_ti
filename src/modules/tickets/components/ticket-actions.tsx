"use client";

// Ações sobre um PR na página de detalhes, cada uma em um diálogo.
// Só aparecem as ações que fazem sentido para o status do PR e o papel de quem
// está usando (domain/available-actions.ts). O servidor confere tudo de novo.
import {
  CircleCheck,
  CircleX,
  Flag,
  Info,
  LoaderCircle,
  PauseCircle,
  PencilLine,
  Play,
  RotateCcw,
  UserRoundCog,
  X,
} from "lucide-react";
import { Fragment, useActionState, useState, type ReactNode } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { cn } from "@/lib/cn";
import { formatDateTime, formatDuration } from "@/modules/dashboard/domain/format";
import {
  addCommentAction,
  assignTicketAction,
  cancelTicketAction,
  changePriorityAction,
  concludeTicketAction,
  editTicketAction,
  pendingTicketAction,
  reopenTicketAction,
  startTicketAction,
} from "../actions";
import { TicketPrinterSelect } from "@/modules/printers/components/ticket-printer-select";
import type { TicketPrinterOption } from "@/modules/printers/queries/tickets";
import type { TicketActions } from "../domain/available-actions";
import { LIMITS } from "../domain/rules";
import { deadlinesOnPriorityChange } from "../domain/sla";
import type { TicketStatus } from "../status";

export type ActionTicket = {
  id: number;
  updatedAt: Date;
  status: TicketStatus;
  title: string;
  description: string;
  categoryId: number;
  priorityId: number;
  assigneeId: number | null;
  printerId: number | null;
  sectorName: string;
  openedAt: Date;
  dueAt: Date;
  responseDueAt: Date;
  firstResponseAt: Date | null;
};

export type ActionOptions = {
  viewerId: number;
  printers: TicketPrinterOption[];
  technicians: { id: number; name: string }[];
  categories: { id: number; name: string }[];
  priorities: { id: number; name: string; color: string; level: number; responseSlaMinutes: number; resolutionSlaMinutes: number }[];
};

const textarea = cn(inputClass, "resize-y");
const btn =
  "inline-flex w-full items-center gap-2 rounded-lg border border-border-strong px-3 py-2 text-left text-xs font-medium text-muted transition-colors hover:border-gold-line hover:text-text";
const primaryBtn =
  "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gold px-3 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright";

/** Cartão "Ações" da coluna lateral. */
export function TicketActionsCard({ ticket, actions, options }: { ticket: ActionTicket; actions: TicketActions; options: ActionOptions }) {
  const [notice, setNotice] = useState<string | null>(null);
  const common = { ticket, onSuccess: setNotice };
  const closed = ticket.status === "CONCLUIDO" || ticket.status === "CANCELADO";

  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5" aria-labelledby="acoes-titulo">
      <h3 id="acoes-titulo" className="mb-3 text-sm font-semibold">
        Ações
      </h3>
      {notice && (
        <p role="status" className="animate-fade-in mb-3 flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-xs text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fechar aviso" className="rounded p-0.5 hover:bg-success/15">
            <X className="size-3.5" />
          </button>
        </p>
      )}

      {/* Todos os diálogos ficam montados e só os que se aplicam aparecem: assim, quando
          uma ação muda o status (e o botão dela some), o aviso de sucesso ainda é exibido. */}
      <div className="space-y-2 [&>[hidden]]:hidden">
        <div hidden={!actions.start}><StartDialog {...common} /></div>
        <div hidden={!actions.conclude}><ConcludeDialog {...common} /></div>
        {actions.concludeBlocked && <Blocked icon={<CircleCheck className="size-4" />} label="Concluir" reason={actions.concludeBlocked} />}
        <div hidden={!actions.reopen}><ReopenDialog {...common} /></div>
        {actions.reopenBlocked && <Blocked icon={<RotateCcw className="size-4" />} label="Reabrir" reason={actions.reopenBlocked} />}
        <div hidden={!actions.pending}><PendingDialog {...common} /></div>
        <div hidden={!actions.assign}><AssignDialog {...common} options={options} canUnassign={actions.unassign} /></div>
        <div hidden={!actions.priority}><PriorityDialog {...common} options={options} /></div>
        <div hidden={!actions.edit}><EditDialog {...common} options={options} /></div>
        <div hidden={!actions.cancel}><CancelDialog {...common} /></div>
      </div>

      {closed && !actions.reopen && !actions.reopenBlocked && (
        <p className="text-xs text-faint">PR encerrado: só é possível comentar.</p>
      )}
    </section>
  );
}

type DialogProps = { ticket: ActionTicket; onSuccess: (message: string) => void };

/** Identificação do PR e versão que a tela tinha (proteção contra alteração simultânea). */
function TicketRef({ ticket }: { ticket: ActionTicket }) {
  return (
    <>
      <input type="hidden" name="ticketId" value={ticket.id} />
      <input type="hidden" name="expectedUpdatedAt" value={ticket.updatedAt.toISOString()} />
    </>
  );
}

function StartDialog({ ticket, onSuccess }: DialogProps) {
  const resume = ticket.status === "PENDENTE";
  return (
    <FormDialog
      title={resume ? "Retomar atendimento" : "Iniciar atendimento"}
      trigger={{ className: primaryBtn, content: <><Play className="size-4" aria-hidden />{resume ? "Retomar atendimento" : "Iniciar atendimento"}</> }}
      action={startTicketAction}
      submitLabel={resume ? "Retomar" : "Iniciar"}
      onSuccess={onSuccess}
    >
      {() => (
        <>
          <TicketRef ticket={ticket} />
          <p className="text-sm text-muted">O status do PR passa para <strong className="text-text">Em andamento</strong>.</p>
          {ticket.assigneeId === null && (
            <Hint>O PR está sem responsável: você será definido como responsável técnico.</Hint>
          )}
        </>
      )}
    </FormDialog>
  );
}

function PendingDialog({ ticket, onSuccess }: DialogProps) {
  return (
    <FormDialog
      title="Marcar como pendente"
      description="Use quando o atendimento depende do solicitante ou de terceiros."
      trigger={{ className: btn, content: <><PauseCircle className="size-4" aria-hidden />Marcar como pendente</> }}
      action={pendingTicketAction}
      submitLabel="Marcar como pendente"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <>
          <TicketRef ticket={ticket} />
          <Field label="Motivo da pendência *" invalid={errorField === "detail"} hint="Ex.: aguardando peça, aguardando retorno do solicitante.">
            <textarea name="detail" required autoFocus rows={4} maxLength={LIMITS.detailMax} defaultValue={values?.detail} className={textarea} />
          </Field>
        </>
      )}
    </FormDialog>
  );
}

function ConcludeDialog({ ticket, onSuccess }: DialogProps) {
  return (
    <FormDialog
      title="Concluir PR"
      description="Registre o que foi feito. Depois de concluído, o PR só muda por reabertura (até 30 dias)."
      trigger={{ className: btn, content: <><CircleCheck className="size-4 text-success" aria-hidden />Concluir PR</> }}
      action={concludeTicketAction}
      submitLabel="Concluir PR"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <>
          <TicketRef ticket={ticket} />
          <Field label="Solução aplicada *" invalid={errorField === "solution"}>
            <textarea name="solution" required autoFocus rows={4} maxLength={LIMITS.detailMax} defaultValue={values?.solution} className={textarea} />
          </Field>
          <Field label="Observações finais" hint="Opcional. Ex.: garantia acionada, orientação dada ao usuário.">
            <textarea name="notes" rows={2} maxLength={LIMITS.detailMax} defaultValue={values?.notes} className={textarea} />
          </Field>
          <Confirm invalid={errorField === "confirm"} defaultChecked={values?.confirm === "on"}>
            Confirmo que o problema foi resolvido.
          </Confirm>
        </>
      )}
    </FormDialog>
  );
}

function CancelDialog({ ticket, onSuccess }: DialogProps) {
  return (
    <FormDialog
      title="Cancelar PR"
      description="Para PRs inválidos, duplicados ou que não precisam mais de atendimento."
      trigger={{ className: cn(btn, "hover:border-danger/50 hover:text-danger"), content: <><CircleX className="size-4" aria-hidden />Cancelar PR</> }}
      action={cancelTicketAction}
      submitLabel="Cancelar PR"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <>
          <TicketRef ticket={ticket} />
          <Field label="Justificativa do cancelamento *" invalid={errorField === "reason"}>
            <textarea name="reason" required autoFocus rows={3} maxLength={LIMITS.detailMax} defaultValue={values?.reason} className={textarea} />
          </Field>
          <Confirm invalid={errorField === "confirm"} defaultChecked={values?.confirm === "on"}>
            Confirmo o cancelamento. Um PR cancelado não pode ser reaberto.
          </Confirm>
        </>
      )}
    </FormDialog>
  );
}

function ReopenDialog({ ticket, onSuccess }: DialogProps) {
  return (
    <FormDialog
      title="Reabrir PR"
      description="O PR volta para Em andamento, com o mesmo responsável e o mesmo prazo."
      trigger={{ className: btn, content: <><RotateCcw className="size-4 text-warning" aria-hidden />Reabrir PR</> }}
      action={reopenTicketAction}
      submitLabel="Reabrir PR"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <>
          <TicketRef ticket={ticket} />
          <Field label="Justificativa da reabertura *" invalid={errorField === "reason"} hint="Ex.: o problema voltou a acontecer.">
            <textarea name="reason" required autoFocus rows={3} maxLength={LIMITS.detailMax} defaultValue={values?.reason} className={textarea} />
          </Field>
          {ticket.assigneeId === null && <Hint>Sem responsável, o PR volta como Aberto.</Hint>}
        </>
      )}
    </FormDialog>
  );
}

function AssignDialog({ ticket, onSuccess, options, canUnassign }: DialogProps & { options: ActionOptions; canUnassign: boolean }) {
  const viewerIsTech = options.technicians.some((t) => t.id === options.viewerId);
  return (
    <FormDialog
      title={ticket.assigneeId === null ? "Atribuir responsável" : "Trocar responsável"}
      trigger={{
        className: btn,
        content: <><UserRoundCog className="size-4" aria-hidden />{ticket.assigneeId === null ? "Atribuir responsável" : "Trocar responsável"}</>,
      }}
      action={assignTicketAction}
      submitLabel="Salvar"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <AssigneePicker
          key={ticket.updatedAt.getTime()}
          ticket={ticket}
          technicians={options.technicians}
          initial={values?.assigneeId ?? (ticket.assigneeId === null ? (viewerIsTech ? String(options.viewerId) : "") : String(ticket.assigneeId))}
          viewerId={viewerIsTech ? options.viewerId : null}
          canUnassign={canUnassign}
          invalid={errorField === "assigneeId"}
          reason={values?.reason}
        />
      )}
    </FormDialog>
  );
}

function AssigneePicker({
  ticket,
  technicians,
  initial,
  viewerId,
  canUnassign,
  invalid,
  reason,
}: {
  ticket: ActionTicket;
  technicians: ActionOptions["technicians"];
  initial: string;
  viewerId: number | null;
  canUnassign: boolean;
  invalid: boolean;
  reason: string | undefined;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TicketRef ticket={ticket} />
      <Field label="Responsável técnico" invalid={invalid} hint="Somente técnicos e administradores ativos.">
        <div className="flex gap-2">
          <select name="assigneeId" autoFocus value={value} onChange={(e) => setValue(e.target.value)} className={inputClass}>
            <option value="" disabled={!canUnassign}>
              {canUnassign ? "Sem responsável (remover)" : "Escolha o técnico…"}
            </option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.id === ticket.assigneeId ? " (atual)" : ""}
              </option>
            ))}
          </select>
          {viewerId !== null && value !== String(viewerId) && (
            <button
              type="button"
              onClick={() => setValue(String(viewerId))}
              className="shrink-0 rounded-lg border border-border-strong px-3 text-xs font-medium text-muted hover:border-gold-line hover:text-text"
            >
              Atribuir a mim
            </button>
          )}
        </div>
      </Field>
      <ReasonField defaultValue={reason} hint="Ex.: redistribuição da carga, especialidade do técnico, férias." />
      {ticket.status === "EM_ANDAMENTO" && <Hint>Em andamento, o PR precisa de responsável: só é possível trocar.</Hint>}
    </>
  );
}

function PriorityDialog({ ticket, onSuccess, options }: DialogProps & { options: ActionOptions }) {
  return (
    <FormDialog
      title="Alterar prioridade"
      description="Os prazos são recalculados pela regra de SLA."
      trigger={{ className: btn, content: <><Flag className="size-4" aria-hidden />Alterar prioridade</> }}
      action={changePriorityAction}
      submitLabel="Alterar prioridade"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <PriorityPicker
          key={ticket.updatedAt.getTime()}
          ticket={ticket}
          priorities={options.priorities}
          initial={values?.priorityId ?? ""}
          invalid={errorField === "priorityId"}
          reason={values?.reason}
        />
      )}
    </FormDialog>
  );
}

function PriorityPicker({
  ticket,
  priorities,
  initial,
  invalid,
  reason,
}: {
  ticket: ActionTicket;
  priorities: ActionOptions["priorities"];
  initial: string;
  invalid: boolean;
  reason: string | undefined;
}) {
  const [selected, setSelected] = useState(initial);
  // A prévia usa o horário do momento da escolha (lido no navegador, nunca no servidor:
  // "initial" só vem preenchido depois de um erro, já no navegador).
  const [now, setNow] = useState<Date | null>(() => (initial ? new Date() : null));
  const choose = (id: string) => {
    setSelected(id);
    setNow(new Date());
  };

  const from = priorities.find((p) => p.id === ticket.priorityId);
  const to = priorities.find((p) => String(p.id) === selected);
  const next = now && from && to ? deadlinesOnPriorityChange(ticket, from, to, now) : null;
  // Primeira resposta já registrada: o prazo dela não muda.
  const responseDueAt = next && (ticket.firstResponseAt ? ticket.responseDueAt : next.responseDueAt);

  return (
    <>
      <TicketRef ticket={ticket} />
      <fieldset>
        <legend className={cn("mb-1.5 text-xs font-medium", invalid ? "text-danger" : "text-muted")}>Nova prioridade *</legend>
        <div className="grid grid-cols-2 gap-2">
          {priorities.map((p) => {
            const current = p.id === ticket.priorityId;
            return (
              <label
                key={p.id}
                className={cn(
                  "rounded-lg border bg-surface-2 p-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold",
                  current ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                  String(p.id) === selected ? "border-gold bg-gold-soft ring-1 ring-gold" : "border-border-strong hover:border-gold-line",
                )}
              >
                <input
                  type="radio"
                  name="priorityId"
                  value={p.id}
                  disabled={current}
                  checked={String(p.id) === selected}
                  onChange={() => choose(String(p.id))}
                  className="sr-only"
                />
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
                  {p.name}
                  {current && <span className="text-[10px] font-normal text-faint">(atual)</span>}
                </span>
                <span className="mt-0.5 block text-[11px] text-faint">
                  Resposta {formatDuration(p.responseSlaMinutes)} · Resolução {formatDuration(p.resolutionSlaMinutes)}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-2 rounded-lg border border-border bg-bg/40 p-3 text-xs sm:grid-cols-2">
        <Preview label="Prazo de resolução" from={ticket.dueAt} to={next?.dueAt ?? null} />
        <Preview label="Prazo de primeira resposta" from={ticket.responseDueAt} to={responseDueAt ?? null} />
        <p className="flex items-start gap-1.5 text-[11px] text-faint sm:col-span-2">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Mais urgente: o prazo encurta a partir de agora (nunca aumenta). Menos urgente: abertura + novo SLA. O valor definitivo é calculado ao salvar.
        </p>
      </div>
      <ReasonField defaultValue={reason} hint="Ex.: impacto maior do que o informado na abertura." />
    </>
  );
}

function Preview({ label, from, to }: { label: string; from: Date; to: Date | null }) {
  const changed = to !== null && to.getTime() !== from.getTime();
  return (
    <div>
      <p className="text-faint">{label}</p>
      <p className="mt-0.5 font-medium">
        {changed ? (
          <>
            <span className="text-faint line-through">{formatDateTime(from)}</span> → <span className="text-text">{formatDateTime(to)}</span>
          </>
        ) : (
          <span className="text-text">{formatDateTime(from)}{to !== null && <span className="font-normal text-faint"> (sem mudança)</span>}</span>
        )}
      </p>
    </div>
  );
}

function EditDialog({ ticket, onSuccess, options }: DialogProps & { options: ActionOptions }) {
  return (
    <FormDialog
      title="Editar informações"
      description="As alterações ficam registradas na linha do tempo, com o antes e o depois."
      trigger={{ className: btn, content: <><PencilLine className="size-4" aria-hidden />Editar informações</> }}
      action={editTicketAction}
      submitLabel="Salvar alterações"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        // Recriado a cada nova versão do PR: os campos mostram sempre os valores atuais.
        <Fragment key={ticket.updatedAt.getTime()}>
          <TicketRef ticket={ticket} />
          <Field label="Título *" invalid={errorField === "title"}>
            <input
              name="title"
              required
              autoFocus
              minLength={LIMITS.titleMin}
              maxLength={LIMITS.titleMax}
              defaultValue={values?.title ?? ticket.title}
              className={inputClass}
            />
          </Field>
          <Field label="Descrição *" invalid={errorField === "description"}>
            <textarea
              name="description"
              required
              minLength={LIMITS.descriptionMin}
              maxLength={LIMITS.descriptionMax}
              rows={6}
              defaultValue={values?.description ?? ticket.description}
              className={textarea}
            />
          </Field>
          <Field label="Categoria *" invalid={errorField === "categoryId"}>
            <select name="categoryId" defaultValue={values?.categoryId ?? String(ticket.categoryId)} className={inputClass}>
              {options.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Impressora" invalid={errorField === "printerId"}>
            <TicketPrinterSelect options={options.printers} sectorName={ticket.sectorName} defaultValue={values?.printerId ?? String(ticket.printerId ?? "")} className={inputClass} />
          </Field>
          <Hint>O setor do solicitante é um registro da abertura e não pode ser editado.</Hint>
        </Fragment>
      )}
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Comentário (formulário na própria seção de comentários)
// ---------------------------------------------------------------------------

export function CommentForm({ ticketId }: { ticketId: number }) {
  const [state, formAction, pending] = useActionState(addCommentAction, null);
  const error = state && !state.ok ? state : null;
  // Após comentar, o campo é recriado vazio.
  const [sent, setSent] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state?.ok) setSent((n) => n + 1);
  }

  return (
    <form action={formAction} className="mt-4 space-y-2 border-t border-border pt-4">
      <input type="hidden" name="ticketId" value={ticketId} />
      <label className="block">
        <span className={cn("mb-1.5 block text-xs font-medium", error?.field === "body" ? "text-danger" : "text-muted")}>Novo comentário</span>
        <textarea
          key={sent}
          name="body"
          required
          rows={3}
          maxLength={LIMITS.commentMax}
          defaultValue={error?.values?.body}
          placeholder="Escreva uma atualização, pergunta ou resposta…"
          className={cn(textarea, error?.field === "body" && "border-danger/60")}
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error.message}
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright disabled:opacity-60"
        >
          {pending && <LoaderCircle className="size-3.5 animate-spin" aria-hidden />}
          {pending ? "Enviando…" : "Comentar"}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

/** Motivo opcional, registrado no histórico junto com a alteração. */
function ReasonField({ defaultValue, hint }: { defaultValue: string | undefined; hint: string }) {
  return (
    <Field label="Motivo (opcional)" hint={hint}>
      <textarea name="reason" rows={2} maxLength={LIMITS.detailMax} defaultValue={defaultValue} className={textarea} />
    </Field>
  );
}

function Confirm({ invalid, defaultChecked, children }: { invalid: boolean; defaultChecked: boolean; children: ReactNode }) {
  return (
    <label className={cn("flex items-start gap-2 text-xs", invalid ? "text-danger" : "text-muted")}>
      <input type="checkbox" name="confirm" required defaultChecked={defaultChecked} className="mt-0.5 accent-[var(--gold)]" />
      {children}
    </label>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 rounded-lg border border-border bg-bg/40 px-3 py-2 text-[11px] text-muted">
      <Info className="mt-px size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function Blocked({ icon, label, reason }: { icon: ReactNode; label: string; reason: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-faint" title={reason}>
      <span className="flex items-center gap-2 font-medium">
        {icon}
        {label}
      </span>
      <span className="mt-0.5 block text-[11px]">{reason}</span>
    </div>
  );
}
