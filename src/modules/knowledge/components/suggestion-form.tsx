"use client";
// Técnico propõe o novo texto de um artigo publicado; o administrador decide na fila de revisão.
import Link from "next/link";
import { useActionState } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { saveSuggestionAction } from "../actions";

export function SuggestionForm({ articleId, slug, initial }: { articleId: number; slug: string; initial: { title: string; summary: string; content: string } }) {
  const [state, action, pending] = useActionState(saveSuggestionAction, null);
  const values = state?.values ?? initial;
  const error = state && !state.ok ? state.field : undefined;
  return (
    <form key={JSON.stringify(values)} action={action} className="space-y-4">
      <input type="hidden" name="articleId" value={articleId} />
      <Field label="Título *" invalid={error === "title"}>
        <input name="title" defaultValue={values.title} maxLength={200} required className={inputClass} />
      </Field>
      <Field label="Resumo *" invalid={error === "summary"}>
        <textarea name="summary" rows={2} maxLength={500} required defaultValue={values.summary} className={`${inputClass} resize-y`} />
      </Field>
      <Field label="Conteúdo (Markdown) *" invalid={error === "content"}>
        <textarea name="content" rows={18} required defaultValue={values.content} spellCheck className={`${inputClass} min-h-60 resize-y font-mono text-[13px] leading-relaxed`} />
      </Field>
      <Field label="O que mudou e por quê *" hint="O administrador lê isto antes de aplicar." invalid={error === "reason"}>
        <input name="reason" defaultValue={state?.values?.reason ?? ""} maxLength={300} required className={inputClass} placeholder="Ex.: o passo 3 mudou na nova versão do driver" />
      </Field>
      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Link href={`/base-conhecimento/artigos/${slug}`} className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:text-text">
          Cancelar
        </Link>
        <button type="submit" disabled={pending} className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          {pending ? "Enviando…" : "Enviar sugestão"}
        </button>
      </div>
    </form>
  );
}
