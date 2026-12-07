"use client";

// Botões de mudança de status do artigo (enviar para revisão, publicar, arquivar...).
import { useActionState } from "react";
import type { KbArticleStatus } from "@/generated/prisma/enums";
import { changeArticleStatusAction } from "../actions";
import { STATUS_LABEL } from "../domain/rules";

const BUTTON_LABEL: Record<KbArticleStatus, string> = {
  RASCUNHO: "Voltar para rascunho",
  EM_REVISAO: "Enviar para revisão",
  PUBLICADO: "Publicar",
  ARQUIVADO: "Arquivar",
};

export function ArticleStatusActions({ id, expectedUpdatedAt, options }: { id: number; expectedUpdatedAt: string; options: KbArticleStatus[] }) {
  const [state, action, pending] = useActionState(changeArticleStatusAction, null);
  if (options.length === 0) return null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
      {options.map((to) => (
        <button
          key={to}
          type="submit"
          name="to"
          value={to}
          disabled={pending}
          title={`Mudar para ${STATUS_LABEL[to]}`}
          className={
            to === "PUBLICADO"
              ? "rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50"
              : "rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:text-text disabled:opacity-50"
          }
        >
          {BUTTON_LABEL[to]}
        </button>
      ))}
      {state && (
        <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-xs text-success" : "text-xs text-danger"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
