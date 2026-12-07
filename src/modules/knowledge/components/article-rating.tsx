"use client";

// "Foi útil?": voto do usuário atual. Quem já votou pode trocar ou remover o voto.
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useActionState, useState } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { rateArticleAction, removeRatingAction } from "../actions";

type Mine = { helpful: boolean; reason: string | null } | null;

export function ArticleRating({ articleId, mine }: { articleId: number; mine: Mine }) {
  const [state, action, pending] = useActionState(rateArticleAction, null);
  const [removeState, removeAction, removing] = useActionState(removeRatingAction, null);
  const [asking, setAsking] = useState(false);
  const error = state && !state.ok ? state : removeState && !removeState.ok ? removeState : null;

  return (
    <section aria-labelledby="kb-util" className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h3 id="kb-util" className="text-sm font-medium">
        Este artigo foi útil?
      </h3>
      <form action={action} className="space-y-3">
        <input type="hidden" name="articleId" value={articleId} />
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            name="helpful"
            value="sim"
            disabled={pending}
            aria-pressed={mine?.helpful === true}
            className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:text-text disabled:opacity-50 aria-pressed:border-gold-line aria-pressed:bg-gold-soft aria-pressed:text-gold-bright"
          >
            <ThumbsUp className="size-3.5" aria-hidden />
            Sim
          </button>
          {asking ? null : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              aria-pressed={mine?.helpful === false}
              className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:text-text aria-pressed:border-gold-line aria-pressed:bg-gold-soft aria-pressed:text-gold-bright"
            >
              <ThumbsDown className="size-3.5" aria-hidden />
              Não
            </button>
          )}
        </div>
        {asking && (
          <div className="space-y-2">
            <Field label="O que faltou?" hint="Opcional. Ajuda a equipe a melhorar o artigo.">
              <input name="reason" defaultValue={mine?.helpful === false ? (mine.reason ?? "") : ""} maxLength={200} className={inputClass} />
            </Field>
            <button type="submit" name="helpful" value="nao" disabled={pending} className="rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
              Enviar avaliação
            </button>
          </div>
        )}
      </form>
      {error && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {error.message}
        </p>
      )}
      {state?.ok && <p className="text-xs text-success">{state.message}</p>}
      {mine && !state?.ok && (
        <form action={removeAction} className="flex flex-wrap items-center gap-3 text-xs text-faint">
          <input type="hidden" name="articleId" value={articleId} />
          <span>Você votou {mine.helpful ? "“Sim”" : "“Não”"}.</span>
          <button type="submit" disabled={removing} className="underline hover:text-text disabled:opacity-50">
            Remover meu voto
          </button>
        </form>
      )}
      <p className="text-[11px] text-faint">Sem login real, o voto é por usuário escolhido no sistema e serve só como indicativo.</p>
    </section>
  );
}
