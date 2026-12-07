"use client";
// Aplicar ou recusar uma sugestão. Recusar exige o motivo; aplicar aceita uma observação.
import { useActionState } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { decideSuggestionAction } from "../actions";

export function SuggestionDecision({ id, canApply, blockedReason }: { id: number; canApply: boolean; blockedReason?: string }) {
  const [state, action, pending] = useActionState(decideSuggestionAction, null);
  return (
    <form action={action} className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <input type="hidden" name="id" value={id} />
      <Field label="Observação" hint="Obrigatória para recusar; fica visível a quem sugeriu." invalid={state?.ok === false && state.field === "note"}>
        <input name="note" defaultValue={state?.values?.note ?? ""} maxLength={300} className={inputClass} />
      </Field>
      {!canApply && blockedReason && <p className="text-xs text-warning">{blockedReason}</p>}
      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="submit" name="decision" value="RECUSAR" disabled={pending} className="rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:text-text disabled:opacity-50">
          Recusar
        </button>
        <button type="submit" name="decision" value="APLICAR" disabled={pending || !canApply} className="rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          Aplicar sugestão
        </button>
      </div>
    </form>
  );
}
