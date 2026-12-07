"use client";
// Restaurar uma versão antiga: pede confirmação antes, porque cria uma versão nova no artigo.
import { useActionState, useState } from "react";
import { restoreVersionAction } from "../actions";

export function RestoreButton({ articleId, number, expectedUpdatedAt }: { articleId: number; number: number; expectedUpdatedAt: string }) {
  const [state, action, pending] = useActionState(restoreVersionAction, null);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="rounded-lg border border-border-strong px-2.5 py-1 text-[11px] font-medium text-muted hover:text-text">
        Restaurar
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="articleId" value={articleId} />
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
      <span className="text-[11px] text-muted">Criar nova versão com o texto da v{number}?</span>
      <button type="submit" disabled={pending} className="rounded-lg bg-gold px-2.5 py-1 text-[11px] font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
        {pending ? "Restaurando…" : "Confirmar"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="text-[11px] text-muted hover:text-text">
        Cancelar
      </button>
      {state && (
        <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-[11px] text-success" : "text-[11px] text-danger"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
