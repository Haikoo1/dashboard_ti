// Página de detalhes de um PR: informações, atendimento, prazos, comentários
// e linha do tempo completa. Somente leitura (as ações vêm na Entrega 6).
import { AlarmClock, CircleCheck, CircleX, ClipboardList, Flame, History, Mail, MessageSquare, SearchX, Timer, UserRound, UserRoundSearch, UserRoundCog, type LucideIcon, Printer } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { connection } from "next/server";
import type { TicketStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { KIND_STYLE } from "@/modules/dashboard/components/activity-section";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime, formatDuration, formatRelative } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { getCurrentUser } from "@/modules/people/current-user";
import { ROLE_LABEL } from "@/modules/people/domain";
import { canAccessHistory } from "@/modules/history/domain/access";
import { availableActions, type TicketActions } from "../domain/available-actions";
import { isStaff } from "../domain/rules";
import { TIMELINE_KIND_LABEL, type TimelineEntry } from "../domain/timeline";
import { getTicketDetail, parseTicketNumber, type TicketComment, type TicketDetail } from "../queries/detail";
import { BackToList } from "./new-ticket-view";
import { TicketSupplies } from "@/modules/supplies/components/ticket-supplies";
import { TicketKnowledge } from "@/modules/knowledge/components/ticket-knowledge";
import { PrinterStatusBadge } from "@/modules/printers/components/printer-status-badge";
import { getTicketPrinterOptions } from "@/modules/printers/queries/tickets";
import { CommentForm, TicketActionsCard, type ActionOptions } from "./ticket-actions";
import { PriorityTag, SlaTag, StatusBadge } from "./ticket-badges";

export async function TicketDetailView({ number: rawNumber, created }: { number: string; created: boolean }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;

  const number = parseTicketNumber(rawNumber);
  const now = new Date();
  const viewer = await getCurrentUser();
  const ticket = number ? await getTicketDetail(db, number, now, viewer) : null;
  if (!ticket) return <TicketNotFound number={number ?? rawNumber} />;

  const openedBy = ticket.timeline.find((e) => e.kind === "aberto")?.actorName;
  const actions = availableActions(
    { status: ticket.status, closedAt: ticket.closedAt, assigneeId: ticket.assignee?.id ?? null, requesterId: ticket.requester.id },
    viewer,
    now,
  );
  const options = viewer && isStaff(viewer.role) ? await loadActionOptions(viewer.id, ticket.printer?.id) : null;

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <BackToList />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-gold">{ticket.number}</span>
          <StatusBadge status={ticket.status} />
          {ticket.critical && (
            <span className="inline-flex items-center gap-1 rounded-md bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger">
              <Flame className="size-3" aria-hidden />
              Crítico
            </span>
          )}
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-balance break-words">{ticket.title}</h2>
        {viewer && canAccessHistory(viewer) && (
          <Link
            href={`/historico/${ticket.number}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gold hover:underline"
          >
            <History className="size-3.5" aria-hidden />
            Ver histórico completo
          </Link>
        )}
        <p className="text-xs text-muted">
          Aberto em {formatDateTime(ticket.openedAt)}
          {openedBy && openedBy !== ticket.requester.name && <> por {openedBy}, em nome de {ticket.requester.name}</>}
          {openedBy && openedBy === ticket.requester.name && <> por {openedBy}</>}
          <span className="text-faint"> · Última atualização {formatRelative(ticket.updatedAt, now)}</span>
        </p>
      </header>

      {created && (
        <p role="status" className="animate-fade-in flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-sm text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          PR aberto com sucesso. Os prazos abaixo foram calculados no momento do registro.
        </p>
      )}

      {ticket.statusNote && <StatusNote note={ticket.statusNote} />}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Card icon={<ClipboardList className="size-4" />} title="Descrição">
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-text">{ticket.description}</p>
          </Card>
          <TicketSupplies number={ticket.number} viewer={viewer} />
          <TicketKnowledge ticket={{ id: ticket.id, number: ticket.number, title: ticket.title, status: ticket.status }} viewer={viewer} />
          <Comments ticket={ticket} now={now} actions={actions} hasViewer={viewer !== null} />
          <Timeline entries={ticket.timeline} now={now} />
        </div>

        <aside className="space-y-5">
          {options ? (
            <TicketActionsCard
              ticket={{
                id: ticket.id,
                updatedAt: ticket.updatedAt,
                status: ticket.status,
                title: ticket.title,
                description: ticket.description,
                categoryId: ticket.categoryId,
                priorityId: ticket.priorityId,
                assigneeId: ticket.assignee?.id ?? null,
                printerId: ticket.printer?.id ?? null,
                sectorName: ticket.sector,
                openedAt: ticket.openedAt,
                dueAt: ticket.dueAt,
                responseDueAt: ticket.responseDueAt,
                firstResponseAt: ticket.firstResponseAt,
              }}
              actions={actions}
              options={options}
            />
          ) : (
            !viewer && <ChooseUserHint />
          )}
          <Deadlines ticket={ticket} />
          <Service ticket={ticket} />
          <Requester ticket={ticket} />
          {ticket.printer && <LinkedPrinter printer={ticket.printer} staff={viewer !== null && isStaff(viewer.role)} />}
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Situação atual (motivo da pendência, solução, justificativa)
// ---------------------------------------------------------------------------

const NOTE_STYLE: Partial<Record<TicketStatus, { title: string; icon: LucideIcon; className: string }>> = {
  PENDENTE: { title: "Motivo da pendência", icon: AlarmClock, className: "border-warning/35 bg-warning/8 text-warning" },
  CONCLUIDO: { title: "Solução aplicada", icon: CircleCheck, className: "border-success/30 bg-success/8 text-success" },
  CANCELADO: { title: "Justificativa do cancelamento", icon: CircleX, className: "border-border-strong bg-surface text-muted" },
};

export function StatusNote({ note }: { note: NonNullable<TicketDetail["statusNote"]> }) {
  const style = NOTE_STYLE[note.status];
  if (!style) return null;
  const Icon = style.icon;
  return (
    <section className={cn("rounded-xl border px-4 py-3.5", style.className)}>
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
        <span className="inline-flex items-center gap-2">
          <Icon className="size-4 shrink-0" aria-hidden />
          {style.title}
        </span>
        <span className="font-normal opacity-80">
          {note.actorName}, {formatDateTime(note.at)}
        </span>
      </h3>
      <p className="mt-1.5 text-sm whitespace-pre-wrap text-text">{note.detail}</p>
      {note.notes && (
        <p className="mt-2 text-xs whitespace-pre-wrap text-muted">
          <span className="font-medium text-text">Observações finais: </span>
          {note.notes}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Coluna lateral: prazos, atendimento e solicitante
// ---------------------------------------------------------------------------

export function Deadlines({ ticket }: { ticket: TicketDetail }) {
  const closed = ticket.closedAt !== null;
  return (
    <Card icon={<Timer className="size-4" />} title="Prazos (SLA)" action={<SlaTag sla={ticket.resolutionSla} />}>
      <dl className="space-y-3 text-xs">
        <Info label="Prazo de resolução">
          <span className={cn(ticket.resolutionSla.kind === "atrasado" && "font-medium text-danger")}>{formatDateTime(ticket.dueAt)}</span>
        </Info>
        <Info label="Prazo de primeira resposta">{formatDateTime(ticket.responseDueAt)}</Info>
        <Info label="Primeira resposta">
          <ResponseInfo ticket={ticket} />
        </Info>
        <Info label={closed ? "Tempo até o encerramento" : "Tempo decorrido desde a abertura"}>
          {formatDuration(ticket.elapsedMinutes)}
        </Info>
        {ticket.closedAt && (
          <Info label={ticket.status === "CANCELADO" ? "Cancelado em" : "Concluído em"}>{formatDateTime(ticket.closedAt)}</Info>
        )}
      </dl>
    </Card>
  );
}

function ResponseInfo({ ticket }: { ticket: TicketDetail }) {
  const sla = ticket.responseSla;
  switch (sla.kind) {
    case "respondido_no_prazo":
      return (
        <>
          {formatDateTime(ticket.firstResponseAt!)}
          <span className="block text-[11px] text-success">Em {formatDuration(sla.minutes)}, dentro do prazo</span>
        </>
      );
    case "respondido_com_atraso":
      return (
        <>
          {formatDateTime(ticket.firstResponseAt!)}
          <span className="block text-[11px] text-danger">
            Em {formatDuration(sla.minutes)}, {formatDuration(sla.overdueMinutes)} após o prazo
          </span>
        </>
      );
    case "aguardando":
      if (ticket.closedAt) return <span className="text-faint">Não registrada</span>;
      return (
        <>
          <span className="text-warning">Aguardando</span>
          <span className="block text-[11px] text-faint">Resta {formatDuration(sla.remainingMinutes)}</span>
        </>
      );
    case "vencido":
      if (ticket.closedAt) return <span className="text-faint">Não registrada</span>;
      return (
        <>
          <span className="font-medium text-danger">Aguardando — prazo vencido</span>
          <span className="block text-[11px] text-danger/80">Há {formatDuration(sla.overdueMinutes)}</span>
        </>
      );
  }
}

export function Service({ ticket }: { ticket: TicketDetail }) {
  return (
    <Card icon={<UserRoundCog className="size-4" />} title="Atendimento">
      <dl className="space-y-3 text-xs">
        <Info label="Responsável técnico">
          {ticket.assignee ? (
            <>
              {ticket.assignee.name}
              <EmailLink email={ticket.assignee.email} />
            </>
          ) : (
            <span className="text-warning">Sem responsável</span>
          )}
        </Info>
        {ticket.assignedAt && <Info label="Atribuído em">{formatDateTime(ticket.assignedAt)}</Info>}
        <Info label="Prioridade">
          <PriorityTag priority={ticket.priority} />
          <span className="block text-[11px] text-faint">
            Resposta {formatDuration(ticket.priority.responseSlaMinutes)} · Resolução {formatDuration(ticket.priority.resolutionSlaMinutes)}
          </span>
        </Info>
        <Info label="Categoria">{ticket.category}</Info>
      </dl>
    </Card>
  );
}

export function Requester({ ticket }: { ticket: TicketDetail }) {
  return (
    <Card icon={<UserRound className="size-4" />} title="Solicitante">
      <dl className="space-y-3 text-xs">
        <Info label="Nome">
          {ticket.requester.name}
          {!ticket.requester.active && <span className="ml-1.5 text-[11px] text-faint">(inativo)</span>}
        </Info>
        <Info label="Setor solicitante">{ticket.sector}</Info>
        <Info label="E-mail">
          <EmailLink email={ticket.requester.email} inline />
        </Info>
      </dl>
    </Card>
  );
}

function EmailLink({ email, inline = false }: { email: string; inline?: boolean }) {
  return (
    <a
      href={`mailto:${email}`}
      className={cn("items-center gap-1 break-all text-muted hover:text-gold", inline ? "inline-flex" : "flex text-[11px]")}
    >
      <Mail className="size-3 shrink-0" aria-hidden />
      {email}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Comentários
// ---------------------------------------------------------------------------

function Comments({ ticket, now, actions, hasViewer }: { ticket: TicketDetail; now: Date; actions: TicketActions; hasViewer: boolean }) {
  const count = ticket.comments.length;
  return (
    <Card
      icon={<MessageSquare className="size-4" />}
      title="Comentários"
      action={<span className="text-xs text-faint">{count === 1 ? "1 comentário" : `${count} comentários`}</span>}
    >
      {count === 0 ? (
        <p className="py-4 text-center text-sm text-faint">Nenhum comentário registrado neste PR.</p>
      ) : (
        <ol className="space-y-3">
          {ticket.comments.map((c) => (
            <CommentItem key={c.id} comment={c} now={now} />
          ))}
        </ol>
      )}
      {actions.comment ? (
        <CommentForm ticketId={ticket.id} />
      ) : (
        <p className="mt-4 border-t border-border pt-4 text-xs text-faint">
          {hasViewer
            ? "Somente o solicitante deste PR e a equipe de TI podem comentar."
            : "Escolha o usuário atual (canto superior direito) para comentar."}
        </p>
      )}
    </Card>
  );
}

export function CommentItem({ comment: c, now }: { comment: TicketComment; now: Date }) {
  // Solicitante e equipe de TI têm cores e etiquetas diferentes.
  const team = !c.byRequester;
  return (
    <li id={`comentario-${c.id}`} className="flex scroll-mt-24 gap-3">
      <Initials name={c.author.name} team={team} />
      <div
        className={cn(
          "min-w-0 flex-1 rounded-lg border px-3.5 py-2.5",
          team ? "border-gold-line/60 bg-gold-soft/40" : "border-border bg-surface-2",
        )}
      >
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-semibold text-text">{c.author.name}</span>
          <span
            className={cn(
              "rounded px-1.5 py-px text-[10px] font-medium",
              team ? "bg-gold-soft text-gold ring-1 ring-gold-line ring-inset" : "bg-info/12 text-info",
            )}
          >
            {team ? `Equipe de TI · ${ROLE_LABEL[c.author.role]}` : "Solicitante"}
          </span>
          {c.visibility === "INTERNO" && (
            <span className="rounded bg-surface-3 px-1.5 py-px text-[10px] font-medium text-faint">Interno</span>
          )}
          <time dateTime={c.createdAt.toISOString()} className="text-faint">
            {formatWhen(c.createdAt, now)}
          </time>
        </p>
        <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap break-words text-text">{c.body}</p>
      </div>
    </li>
  );
}

function Initials({ name, team }: { name: string; team: boolean }) {
  const parts = name.trim().split(/\s+/);
  const initials = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
        team ? "border-gold-line bg-gold-soft text-gold" : "border-info/30 bg-info/10 text-info",
      )}
    >
      {initials}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Linha do tempo
// ---------------------------------------------------------------------------

type TimelineOptions = {
  /** Endereço do comentário citado (padrão: âncora na mesma página). */
  commentHref?: (commentId: number) => string;
  /** Mostra o nome do tipo de ação em cada evento (usado no Histórico). */
  showKind?: boolean;
};

export function Timeline({ entries, now, ...options }: { entries: TimelineEntry[]; now: Date } & TimelineOptions) {
  return (
    <Card
      icon={<History className="size-4" />}
      title="Linha do tempo"
      action={<span className="text-xs text-faint">{entries.length === 1 ? "1 registro" : `${entries.length} registros`}</span>}
    >
      <ol className="relative">
        {entries.map((e, i) => (
          <TimelineItem key={e.id} entry={e} now={now} last={i === entries.length - 1} {...options} />
        ))}
      </ol>
    </Card>
  );
}

function TimelineItem({
  entry: e,
  now,
  last,
  commentHref = (id) => `#comentario-${id}`,
  showKind = false,
}: { entry: TimelineEntry; now: Date; last: boolean } & TimelineOptions) {
  const { icon: Icon, className } = KIND_STYLE[e.kind];
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-border" aria-hidden />}
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface-2", className)}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-sm">
          <span className="font-semibold text-text">{e.actorName}</span> <span className="text-muted">{e.action}</span>
          {e.commentId && (
            <a href={commentHref(e.commentId)} className="ml-1.5 text-xs text-gold hover:underline">
              ver comentário
            </a>
          )}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
          {showKind && (
            <span className={cn("rounded border border-current/30 px-1.5 py-px text-[10px] font-medium", className)}>
              {TIMELINE_KIND_LABEL[e.kind]}
            </span>
          )}
          <time dateTime={e.createdAt.toISOString()}>{formatWhen(e.createdAt, now)}</time>
        </p>

        {e.notes.map((n) => (
          <div key={n.label} className="mt-2 rounded-lg border border-border bg-bg/40 px-3 py-2 text-xs">
            <p className="font-medium text-muted">{n.label}</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-text">{n.text}</p>
          </div>
        ))}

        {e.changes.length > 0 && (
          <ul className="mt-2 space-y-1.5 rounded-lg border border-border bg-bg/40 px-3 py-2 text-xs">
            {e.changes.map((c) =>
              c.long ? (
                <li key={c.label}>
                  <details>
                    <summary className="cursor-pointer text-muted hover:text-text">{c.label} alterada (ver antes e depois)</summary>
                    <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                      <LongValue label="Antes" text={c.from} />
                      <LongValue label="Depois" text={c.to} />
                    </div>
                  </details>
                </li>
              ) : (
                <li key={c.label} className="break-words">
                  <span className="text-muted">{c.label}: </span>
                  <span className="text-faint line-through decoration-faint/60">{c.from}</span>
                  <span className="text-faint"> → </span>
                  <span className="text-text">{c.to}</span>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </li>
  );
}

function LongValue({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-md border border-border bg-surface px-2.5 py-2">
      <p className="text-[10px] font-medium tracking-wide text-faint uppercase">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-text">{text}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças comuns
// ---------------------------------------------------------------------------

/** Data e hora; nos últimos 7 dias, também o tempo relativo ("há 3h"). */
export function formatWhen(instant: Date, now: Date): string {
  const recent = now.getTime() - instant.getTime() < 7 * 24 * 60 * 60_000;
  return recent ? `${formatDateTime(instant)} · ${formatRelative(instant, now)}` : formatDateTime(instant);
}

export function Card({ icon, title, action, children }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-7 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">{icon}</span>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-faint">{label}</dt>
      <dd className="mt-0.5 font-medium text-text">{children}</dd>
    </div>
  );
}

/** Impressora vinculada. Solicitantes veem nome, setor e local; a equipe também o status e o cadastro. */
function LinkedPrinter({ printer, staff }: { printer: NonNullable<TicketDetail["printer"]>; staff: boolean }) {
  return (
    <Card icon={<Printer className="size-4" />} title="Impressora" action={staff ? <PrinterStatusBadge status={printer.status} /> : undefined}>
      <dl className="space-y-3 text-xs">
        <Info label="Identificação">
          {staff ? (
            <Link href={`/impressoras/${printer.id}`} className="text-gold hover:underline">
              {printer.name}
            </Link>
          ) : (
            printer.name
          )}
        </Info>
        <Info label="Setor">{printer.sector.name}</Info>
        <Info label="Local">{[printer.location, printer.room].filter(Boolean).join(", ") || "Não informado"}</Info>
      </dl>
    </Card>
  );
}

/** Técnicos, categorias, prioridades e impressoras, para os diálogos de ação. */
async function loadActionOptions(viewerId: number, printerId?: number): Promise<ActionOptions> {
  const [technicians, categories, priorities, printers] = await Promise.all([
    db.user.findMany({ where: { active: true, role: { in: ["TECNICO", "ADMIN"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.category.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.priority.findMany({
      where: { active: true },
      orderBy: { level: "asc" },
      select: { id: true, name: true, color: true, level: true, responseSlaMinutes: true, resolutionSlaMinutes: true },
    }),
    getTicketPrinterOptions(db, printerId),
  ]);
  return { viewerId, technicians, categories, priorities, printers };
}

function ChooseUserHint() {
  return (
    <section className="flex gap-3 rounded-xl border border-warning/30 bg-warning/8 p-4 text-xs text-warning">
      <UserRoundSearch className="size-5 shrink-0" aria-hidden />
      <p>
        <span className="block font-semibold">Nenhum usuário escolhido</span>
        <span className="text-muted">Escolha o usuário atual no canto superior direito para atender, alterar ou comentar este PR.</span>
      </p>
    </section>
  );
}

function TicketNotFound({ number }: { number: string }) {
  return (
    <div className="space-y-4">
      <BackToList />
      <section className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-gold-line bg-gold-soft text-gold">
          <SearchX className="size-7" strokeWidth={1.6} />
        </span>
        <h3 className="mt-4 text-base font-semibold">PR não encontrado</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm break-words text-muted">
          Nenhum PR com o número <span className="font-mono text-text">{number}</span> foi encontrado. Confira o número ou procure na
          listagem.
        </p>
        <Link href="/prs" className="mt-5 inline-block rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
          Ir para a listagem
        </Link>
      </section>
    </div>
  );
}

export function TicketDetailSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="space-y-2">
        <div className="h-4 w-40 animate-pulse rounded bg-surface" />
        <div className="h-6 w-56 animate-pulse rounded bg-surface" />
        <div className="h-7 w-2/3 animate-pulse rounded bg-surface" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-5">
          <div className="h-40 animate-pulse rounded-xl bg-surface" />
          <div className="h-56 animate-pulse rounded-xl bg-surface" />
          <div className="h-80 animate-pulse rounded-xl bg-surface" />
        </div>
        <div className="space-y-5">
          <div className="h-64 animate-pulse rounded-xl bg-surface" />
          <div className="h-56 animate-pulse rounded-xl bg-surface" />
        </div>
      </div>
    </div>
  );
}
