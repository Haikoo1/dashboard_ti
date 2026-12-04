// Detalhe histórico de um PR, organizado em abas (?aba=...):
// resumo, linha do tempo, responsáveis, prioridades e SLA, comentários e solução.
// Somente leitura. Reaproveita as seções da página do PR.
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  CircleX,
  ClipboardList,
  ExternalLink,
  Flag,
  Flame,
  History,
  MessageSquare,
  PauseCircle,
  RotateCcw,
  SearchX,
  Timer,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime, formatDuration } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PriorityTag, StatusBadge } from "@/modules/tickets/components/ticket-badges";
import {
  Card,
  CommentItem,
  Deadlines,
  Info,
  Requester,
  Service,
  Timeline,
  formatWhen,
} from "@/modules/tickets/components/ticket-detail-view";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import type { HistoryTabKey } from "../domain/navigation";
import { ASSIGNMENT_KIND_LABEL, type OutcomeEntry } from "../domain/trajectory";
import { getTicketHistory, type TicketHistory } from "../queries/detail";
import { TicketSupplies } from "@/modules/supplies/components/ticket-supplies";
import { ExportButtons } from "./export-buttons";
import { HistoryAccessDenied, getHistoryAccess } from "./history-access";

const HISTORY_TABS: { key: HistoryTabKey; label: string; icon: LucideIcon }[] = [
  { key: "resumo", label: "Resumo", icon: ClipboardList },
  { key: "linha-do-tempo", label: "Linha do tempo", icon: History },
  { key: "responsaveis", label: "Responsáveis", icon: UsersRound },
  { key: "prioridades", label: "Prioridades e SLA", icon: Flag },
  { key: "comentarios", label: "Comentários e solução", icon: MessageSquare },
];

type Props = { number: string; tab: HistoryTabKey; origin: string };

export async function HistoryDetailView({ number: rawNumber, tab, origin }: Props) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getHistoryAccess();
  if (!access.allowed) return <HistoryAccessDenied viewer={access.viewer} />;

  const number = parseTicketNumber(rawNumber);
  const now = new Date();
  const history = number ? await getTicketHistory(db, number, now, access.viewer) : null;
  const back = origin || "/historico";
  const backLabel = back.startsWith("/historico/solucoes")
    ? "Voltar para as soluções"
    : back.startsWith("/historico/recorrentes")
      ? "Voltar para os problemas recorrentes"
      : back.startsWith("/historico/estatisticas")
        ? "Voltar para as estatísticas"
        : "Voltar para a consulta";
  if (!history) return <NotFound number={number ?? rawNumber} back={back} />;

  const { detail } = history;
  const tabHref = (key: HistoryTabKey) => {
    const params = new URLSearchParams();
    if (key !== "resumo") params.set("aba", key);
    if (origin) params.set("origem", origin);
    const q = params.toString();
    return `/historico/${detail.number}${q ? `?${q}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Link href={back} className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text">
          <ArrowLeft className="size-3.5" aria-hidden />
          {backLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-gold">{detail.number}</span>
          <StatusBadge status={detail.status} />
          {detail.critical && (
            <span className="inline-flex items-center gap-1 rounded-md bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger">
              <Flame className="size-3" aria-hidden />
              Crítico
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <h3 className="text-lg font-semibold tracking-tight text-balance break-words">{detail.title}</h3>
          <div className="flex flex-wrap items-center gap-2">
          <ExportButtons kind="pr" query={`numero=${detail.number}`} label="Histórico completo" />
          <Link
            href={`/prs/${detail.number}`}
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium text-muted hover:border-gold-line hover:text-text"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            Abrir PR
          </Link>
          </div>
        </div>
      </header>

      <nav aria-label="Seções do histórico do PR" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border no-scrollbar">
        {HISTORY_TABS.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={tabHref(key)}
            scroll={false}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-xs font-medium transition-colors sm:text-sm",
              tab === key ? "border-gold text-text" : "border-transparent text-muted hover:text-text",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      <div className="animate-fade-in">
        {tab === "resumo" && (
          <div className="space-y-5">
            <SummaryTab history={history} />
            <TicketSupplies number={detail.number} viewer={access.viewer} />
          </div>
        )}
        {tab === "linha-do-tempo" && (
          <Timeline entries={detail.timeline} now={now} showKind commentHref={(id) => `${tabHref("comentarios")}#comentario-${id}`} />
        )}
        {tab === "responsaveis" && <AssigneesTab history={history} />}
        {tab === "prioridades" && <PrioritiesTab history={history} />}
        {tab === "comentarios" && <CommentsTab history={history} now={now} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resumo
// ---------------------------------------------------------------------------

function SummaryTab({ history }: { history: TicketHistory }) {
  const { detail, assignments, priorities, outcome } = history;
  // Título e descrição originais: o "de" da primeira edição registrada (se houve).
  const edits = detail.timeline.filter((e) => e.kind === "editado").flatMap((e) => e.changes);
  const originalTitle = edits.find((c) => c.label === "Título")?.from ?? null;
  const originalDescription = edits.find((c) => c.label === "Descrição")?.from ?? null;
  const reopenings = outcome.entries.filter((e) => e.kind === "reabertura").length;

  return (
    <div className="space-y-5">
      <section aria-label="Indicadores de tempo" className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Metric icon={Timer} label={detail.closedAt ? "Atendimento total" : "Em aberto há"} value={formatDuration(detail.elapsedMinutes)} />
        <Metric icon={CircleCheck} label="Tempo de resolução" value={history.resolutionMinutes === null ? "—" : formatDuration(history.resolutionMinutes)} />
        <Metric icon={PauseCircle} label="Tempo pendente" value={outcome.pendingMinutes > 0 ? formatDuration(outcome.pendingMinutes) : "—"} />
        <Metric icon={UsersRound} label="Transferências" value={String(assignments.transfers)} />
        <Metric icon={Flag} label="Mudanças de prioridade" value={String(priorities.changes.length)} />
        <Metric icon={RotateCcw} label="Reaberturas" value={String(reopenings)} />
      </section>

      {outcome.closure && <ClosureCard entry={outcome.closure} />}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-5">
          <Card icon={<ClipboardList className="size-4" />} title="Descrição original">
            {originalTitle && (
              <p className="mb-2 text-xs text-muted">
                Título na abertura: <span className="text-text">{originalTitle}</span>
              </p>
            )}
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-text">{originalDescription ?? detail.description}</p>
            {originalDescription && (
              <p className="mt-3 border-t border-border pt-2 text-[11px] text-faint">
                A descrição foi editada depois da abertura. A versão atual e o antes/depois estão na linha do tempo.
              </p>
            )}
          </Card>
          <Card icon={<UsersRound className="size-4" />} title="Atendimento">
            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <Info label="Responsável inicial">{assignments.initial ?? <span className="text-faint">Nunca atribuído</span>}</Info>
              <Info label={detail.assignee ? "Responsável atual" : "Último responsável"}>
                {assignments.last ?? <span className="text-faint">—</span>}
              </Info>
              <Info label="Prioridade original">
                <PriorityTag priority={priorities.original} />
              </Info>
              <Info label="Prazo original de resolução">{formatDateTime(priorities.originalDueAt)}</Info>
              <Info label="Impressora">{detail.printer?.name ?? <span className="text-faint">Nenhuma</span>}</Info>
            </dl>
          </Card>
        </div>
        <aside className="space-y-5">
          <Deadlines ticket={detail} />
          <Service ticket={detail} />
          <Requester ticket={detail} />
        </aside>
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-4" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-base leading-tight font-semibold">{value}</span>
        <span className="block truncate text-[11px] text-muted">{label}</span>
      </span>
    </div>
  );
}

const OUTCOME_STYLE: Record<OutcomeEntry["kind"], { label: string; icon: LucideIcon; className: string; textLabel: string }> = {
  conclusao: { label: "Concluído", icon: CircleCheck, className: "border-success/30 bg-success/8 text-success", textLabel: "Solução aplicada" },
  cancelamento: { label: "Cancelado", icon: CircleX, className: "border-border-strong bg-surface text-muted", textLabel: "Justificativa do cancelamento" },
  pendencia: { label: "Pendência", icon: PauseCircle, className: "border-warning/35 bg-warning/8 text-warning", textLabel: "Motivo da pendência" },
  reabertura: { label: "Reaberto", icon: RotateCcw, className: "border-warning/35 bg-warning/8 text-warning", textLabel: "Justificativa da reabertura" },
};

/** Resultado do atendimento: solução ou justificativa, observações, quem encerrou e quando. */
function ClosureCard({ entry }: { entry: OutcomeEntry }) {
  const style = OUTCOME_STYLE[entry.kind];
  const Icon = style.icon;
  return (
    <section className={cn("rounded-xl border px-4 py-3.5", style.className)} aria-label="Resultado do atendimento">
      <h3 className="flex flex-wrap items-center gap-x-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-2">
          <Icon className="size-4" aria-hidden />
          Resultado: {style.label}
        </span>
        <span className="font-normal opacity-80">
          por {entry.actorName}, em {formatDateTime(entry.at)}
        </span>
      </h3>
      <p className="mt-1.5 text-[11px] font-medium opacity-80">{style.textLabel}</p>
      <p className="text-sm whitespace-pre-wrap text-text">{entry.text ?? "Não registrado."}</p>
      {entry.notes && (
        <p className="mt-2 text-xs whitespace-pre-wrap text-muted">
          <span className="font-medium text-text">Observações finais: </span>
          {entry.notes}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Responsáveis
// ---------------------------------------------------------------------------

function AssigneesTab({ history }: { history: TicketHistory }) {
  const { assignments } = history;
  if (assignments.entries.length === 0) {
    return <EmptyTab icon={UsersRound} text="Nenhuma atribuição registrada: este PR nunca teve responsável." />;
  }
  const total = assignments.stints.reduce((s, x) => s + x.minutes, 0);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card
        icon={<UsersRound className="size-4" />}
        title="Atribuições e transferências"
        action={
          <span className="text-xs text-faint">
            {assignments.transfers === 1 ? "1 transferência" : `${assignments.transfers} transferências`}
          </span>
        }
      >
        <ol className="space-y-3">
          {assignments.entries.map((e) => (
            <li key={e.id} className="rounded-lg border border-border bg-bg/40 px-3.5 py-2.5 text-xs">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={cn(
                    "rounded px-1.5 py-px text-[10px] font-medium",
                    e.kind === "remocao" ? "bg-warning/12 text-warning" : e.kind === "transferencia" ? "bg-info/12 text-info" : "bg-gold-soft text-gold",
                  )}
                >
                  {ASSIGNMENT_KIND_LABEL[e.kind]}
                </span>
                <span className="text-faint">{formatDateTime(e.at)}</span>
              </p>
              <p className="mt-1.5 text-sm">
                {e.from && <span className="text-faint line-through decoration-faint/60">{e.from}</span>}
                {e.from && e.to && <ArrowRight className="mx-1.5 inline size-3.5 text-faint" aria-hidden />}
                {e.to ? <span className="font-medium text-text">{e.to}</span> : <span className="text-warning">sem responsável</span>}
              </p>
              <p className="mt-1 text-faint">Registrado por {e.actorName}</p>
              <p className="mt-1 text-muted">
                <span className="text-faint">Motivo: </span>
                {e.reason ?? <span className="text-faint italic">não registrado</span>}
              </p>
            </li>
          ))}
        </ol>
      </Card>
      <Card icon={<Timer className="size-4" />} title="Tempo com cada responsável">
        <ul className="space-y-2.5 text-xs">
          {assignments.stints.map((s, i) => (
            <li key={i}>
              <p className="flex justify-between gap-2">
                <span className="font-medium text-text">{s.name}</span>
                <span className="text-muted">{formatDuration(s.minutes)}</span>
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-gold" style={{ width: `${total > 0 ? Math.max(2, (s.minutes / total) * 100) : 0}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-faint">
                {formatDateTime(s.from)} → {s.ongoing ? "agora" : formatDateTime(s.to)}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-border pt-2 text-[11px] text-faint">
          Do registro da atribuição até a troca seguinte ou o encerramento do PR.
        </p>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Prioridades e SLA
// ---------------------------------------------------------------------------

function PrioritiesTab({ history }: { history: TicketHistory }) {
  const { priorities, detail } = history;
  return (
    <div className="space-y-5">
      <Card icon={<Flag className="size-4" />} title="Prioridade original e prazos da abertura">
        <dl className="grid gap-3 text-xs sm:grid-cols-3">
          <Info label="Prioridade original">
            <PriorityTag priority={priorities.original} />
          </Info>
          <Info label="Prazo de primeira resposta">{formatDateTime(priorities.originalResponseDueAt)}</Info>
          <Info label="Prazo de resolução">{formatDateTime(priorities.originalDueAt)}</Info>
        </dl>
      </Card>

      <Card
        icon={<History className="size-4" />}
        title="Alterações de prioridade"
        action={<span className="text-xs text-faint">{priorities.changes.length === 1 ? "1 alteração" : `${priorities.changes.length} alterações`}</span>}
      >
        {priorities.changes.length === 0 ? (
          <p className="py-3 text-center text-sm text-faint">A prioridade não foi alterada desde a abertura.</p>
        ) : (
          <ol className="space-y-3">
            {priorities.changes.map((c) => (
              <li key={c.id} className="rounded-lg border border-border bg-bg/40 px-3.5 py-2.5 text-xs">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <PriorityTag priority={c.from} />
                  <ArrowRight className="size-3.5 text-faint" aria-hidden />
                  <PriorityTag priority={c.to} />
                  <span
                    className={cn(
                      "rounded px-1.5 py-px text-[10px] font-medium",
                      c.direction === "mais_urgente" ? "bg-danger-soft text-danger" : "bg-surface-3 text-muted",
                    )}
                  >
                    {c.direction === "mais_urgente" ? "Mais urgente" : "Menos urgente"}
                  </span>
                </p>
                <p className="mt-1 text-faint">
                  {formatDateTime(c.at)} · por {c.actorName}
                </p>
                <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                  <DeadlineChange label="Prazo de resolução" from={c.fromDueAt} to={c.toDueAt} />
                  <DeadlineChange label="Prazo de primeira resposta" from={c.fromResponseDueAt} to={c.toResponseDueAt} />
                </dl>
                <p className="mt-2 text-muted">
                  <span className="text-faint">Motivo: </span>
                  {c.reason ?? <span className="text-faint italic">não registrado</span>}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Deadlines ticket={detail} />
        <p className="rounded-xl border border-border bg-surface p-4 text-xs leading-relaxed text-faint">
          Os prazos acima são os valores registrados em cada alteração, pela regra de SLA vigente naquele momento. Eles não são
          recalculados: se a regra mudar no futuro, o histórico continua mostrando o que foi aplicado.
        </p>
      </div>
    </div>
  );
}

function DeadlineChange({ label, from, to }: { label: string; from: Date | null; to: Date | null }) {
  const changed = from && to && from.getTime() !== to.getTime();
  return (
    <div>
      <dt className="text-faint">{label}</dt>
      <dd className="mt-0.5 font-medium">
        {changed ? (
          <>
            <span className="text-faint line-through">{formatDateTime(from)}</span> → <span className="text-text">{formatDateTime(to)}</span>
          </>
        ) : (
          <span className="text-text">
            {to ? formatDateTime(to) : "—"} <span className="font-normal text-faint">(sem mudança)</span>
          </span>
        )}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Comentários e solução
// ---------------------------------------------------------------------------

function CommentsTab({ history, now }: { history: TicketHistory; now: Date }) {
  const { detail, outcome } = history;
  const internal = detail.comments.filter((c) => c.visibility === "INTERNO").length;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card
        icon={<MessageSquare className="size-4" />}
        title="Comentários"
        action={
          <span className="text-xs text-faint">
            {detail.comments.length} {detail.comments.length === 1 ? "comentário" : "comentários"}
            {internal > 0 && ` · ${internal} ${internal === 1 ? "interno" : "internos"}`}
          </span>
        }
      >
        {detail.comments.length === 0 ? (
          <p className="py-4 text-center text-sm text-faint">Nenhum comentário registrado neste PR.</p>
        ) : (
          <ol className="space-y-3">
            {detail.comments.map((c) => (
              <CommentItem key={c.id} comment={c} now={now} />
            ))}
          </ol>
        )}
      </Card>
      <Card icon={<CircleCheck className="size-4" />} title="Soluções e justificativas">
        {outcome.entries.length === 0 ? (
          <p className="py-3 text-center text-sm text-faint">Nenhuma pendência, conclusão, cancelamento ou reabertura registrada.</p>
        ) : (
          <ol className="space-y-2.5">
            {outcome.entries.map((e) => {
              const style = OUTCOME_STYLE[e.kind];
              const Icon = style.icon;
              return (
                <li key={e.id} className="rounded-lg border border-border bg-bg/40 px-3 py-2.5 text-xs">
                  <p className="flex items-center gap-1.5 font-medium">
                    <Icon className={cn("size-3.5", style.className.split(" ").find((x) => x.startsWith("text-")))} aria-hidden />
                    {style.textLabel}
                  </p>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {formatWhen(e.at, now)} · {e.actorName}
                    {e.kind === "pendencia" && (e.endedAt ? ` · retomado em ${formatDateTime(e.endedAt)}` : " · ainda pendente")}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-text">{e.text ?? "Não registrado."}</p>
                  {e.notes && <p className="mt-1.5 whitespace-pre-wrap text-muted">Observações: {e.notes}</p>}
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function EmptyTab({ icon: Icon, text }: { icon: LucideIcon; text: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
      <Icon className="mx-auto size-7 text-gold-dim" strokeWidth={1.6} aria-hidden />
      <p className="mt-3 text-sm text-muted">{text}</p>
    </div>
  );
}

function NotFound({ number, back }: { number: string; back: string }) {
  return (
    <section className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      <SearchX className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
      <h3 className="mt-3 text-base font-semibold">PR não encontrado</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm break-words text-muted">
        Nenhum PR com o número <span className="font-mono text-text">{number}</span> foi encontrado.
      </p>
      <Link href={back} className="mt-5 inline-block rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
        Voltar para a consulta
      </Link>
    </section>
  );
}

export function HistoryDetailSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="space-y-2">
        <div className="h-4 w-40 animate-pulse rounded bg-surface" />
        <div className="h-7 w-2/3 animate-pulse rounded bg-surface" />
      </div>
      <div className="h-10 animate-pulse rounded bg-surface" />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-surface" />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-xl bg-surface" />
    </div>
  );
}
