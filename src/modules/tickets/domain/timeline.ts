// Linha do tempo de UM PR: descrição em português de cada evento do histórico
// (quem fez, quando e o quê), com os textos e valores registrados no evento.
// Função pura; a consulta (queries/detail.ts) resolve os nomes antes.
import type { TicketEventType, TicketStatus } from "@/generated/prisma/enums";
import type { ActivityKind } from "@/modules/dashboard/domain/activity";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { STATUS_LABEL, isActiveStatus } from "../status";

export type TimelineEventInput = {
  id: number;
  type: TicketEventType;
  createdAt: Date;
  actorId: number;
  actorName: string;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  fromPriorityName: string | null;
  toPriorityName: string | null;
  fromAssigneeName: string | null;
  toAssigneeId: number | null;
  toAssigneeName: string | null;
  fromDueAt: Date | null;
  toDueAt: Date | null;
  fromResponseDueAt: Date | null;
  toResponseDueAt: Date | null;
  detail: string | null;
  notes: string | null;
  /** DADOS_ALTERADOS: { titulo|descricao|categoria|impressora: { de, para } }; CRIADO: só impressora (JSON gravado no evento). */
  changes: unknown;
  commentId: number | null;
};

/** Um valor alterado: "de" → "para". Textos longos são exibidos em bloco. */
export type TimelineChange = { label: string; from: string; to: string; long?: boolean };

/** Texto registrado junto com a ação (motivo, solução, justificativa, observações). */
export type TimelineNote = { label: string; text: string };

/** Nome do tipo de ação, exibido junto de cada evento na linha do tempo do Histórico. */
export const TIMELINE_KIND_LABEL: Record<ActivityKind, string> = {
  aberto: "Abertura",
  atribuido: "Atribuição",
  responsavel_removido: "Responsável removido",
  prioridade: "Prioridade",
  status: "Status",
  concluido: "Conclusão",
  cancelado: "Cancelamento",
  reaberto: "Reabertura",
  comentario: "Comentário",
  editado: "Edição",
};

export type TimelineEntry = {
  id: number;
  kind: ActivityKind;
  createdAt: Date;
  actorName: string;
  /** Ação, sem o nome de quem fez. Ex.: "concluiu o PR". */
  action: string;
  notes: TimelineNote[];
  changes: TimelineChange[];
  /** Comentário relacionado (para levar até ele na seção de comentários). */
  commentId: number | null;
};

export function describeTimelineEvent(e: TimelineEventInput): TimelineEntry {
  const base = {
    id: e.id,
    createdAt: e.createdAt,
    actorName: e.actorName,
    notes: [] as TimelineNote[],
    changes: [] as TimelineChange[],
    commentId: null,
  };

  switch (e.type) {
    case "CRIADO":
      return { ...base, kind: "aberto", action: "abriu o PR", changes: describeDataChanges(e.changes) };

    case "ATRIBUIDO": {
      if (e.toAssigneeId === null) {
        return {
          ...base,
          kind: "responsavel_removido",
          action: e.fromAssigneeName ? `removeu o responsável (${e.fromAssigneeName})` : "removeu o responsável",
          notes: reasonNote(e),
        };
      }
      const action = e.toAssigneeId === e.actorId ? "assumiu o atendimento" : `atribuiu o PR a ${e.toAssigneeName ?? "outro técnico"}`;
      const changes = e.fromAssigneeName
        ? [{ label: "Responsável", from: e.fromAssigneeName, to: e.toAssigneeName ?? "—" }]
        : [];
      return { ...base, kind: "atribuido", action, changes, notes: reasonNote(e) };
    }

    case "PRIORIDADE_ALTERADA": {
      const changes: TimelineChange[] = [];
      if (e.fromDueAt && e.toDueAt && e.fromDueAt.getTime() !== e.toDueAt.getTime()) {
        changes.push({ label: "Prazo de resolução", from: formatDateTime(e.fromDueAt), to: formatDateTime(e.toDueAt) });
      }
      if (e.fromResponseDueAt && e.toResponseDueAt && e.fromResponseDueAt.getTime() !== e.toResponseDueAt.getTime()) {
        changes.push({
          label: "Prazo de primeira resposta",
          from: formatDateTime(e.fromResponseDueAt),
          to: formatDateTime(e.toResponseDueAt),
        });
      }
      return {
        ...base,
        kind: "prioridade",
        action: `alterou a prioridade de ${e.fromPriorityName ?? "—"} para ${e.toPriorityName ?? "—"}`,
        changes,
        notes: reasonNote(e),
      };
    }

    case "STATUS_ALTERADO": {
      const to = e.toStatus!;
      const detail = (label: string) => (e.detail ? [{ label, text: e.detail }] : []);
      if (to === "CONCLUIDO") {
        const notes = detail("Solução aplicada");
        if (e.notes) notes.push({ label: "Observações finais", text: e.notes });
        return { ...base, kind: "concluido", action: "concluiu o PR", notes };
      }
      if (to === "CANCELADO") {
        return { ...base, kind: "cancelado", action: "cancelou o PR", notes: detail("Justificativa do cancelamento") };
      }
      if (e.fromStatus && !isActiveStatus(e.fromStatus)) {
        return { ...base, kind: "reaberto", action: "reabriu o PR", notes: detail("Justificativa da reabertura") };
      }
      const from = e.fromStatus ? STATUS_LABEL[e.fromStatus] : "—";
      return {
        ...base,
        kind: "status",
        action: `alterou o status de ${from} para ${STATUS_LABEL[to]}`,
        notes: to === "PENDENTE" ? detail("Motivo da pendência") : [],
      };
    }

    case "COMENTARIO":
      return { ...base, kind: "comentario", action: "comentou", commentId: e.commentId };

    case "DADOS_ALTERADOS":
      return { ...base, kind: "editado", action: "editou as informações do PR", changes: describeDataChanges(e.changes) };
  }
}

/** Motivo informado na transferência de responsável ou na mudança de prioridade (opcional). */
function reasonNote(e: TimelineEventInput): TimelineNote[] {
  return e.detail ? [{ label: "Motivo", text: e.detail }] : [];
}

/** Lê o JSON de "alteracoes" com segurança (valores inesperados viram "—"). */
function describeDataChanges(raw: unknown): TimelineChange[] {
  if (!raw || typeof raw !== "object") return [];
  const changes = raw as Record<string, { de?: unknown; para?: unknown } | undefined>;
  const text = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : "—");
  const name = (v: unknown) =>
    v && typeof v === "object" && "nome" in v ? text((v as { nome: unknown }).nome) : text(v);

  const out: TimelineChange[] = [];
  if (changes.titulo) out.push({ label: "Título", from: text(changes.titulo.de), to: text(changes.titulo.para) });
  if (changes.categoria) out.push({ label: "Categoria", from: name(changes.categoria.de), to: name(changes.categoria.para) });
  if (changes.impressora) out.push({ label: "Impressora", from: name(changes.impressora.de), to: name(changes.impressora.para) });
  if (changes.descricao) {
    out.push({ label: "Descrição", from: text(changes.descricao.de), to: text(changes.descricao.para), long: true });
  }
  return out;
}
