"use client";

// Arquivar e reativar o acesso (só administrador; quem não pode nem vê estes botões, e o servidor confere de novo).
import { Archive, ArchiveRestore } from "lucide-react";
import { useActionState } from "react";
import { changeAccessStatusAction } from "../actions";

export function AccessStatusActions({ id, expectedUpdatedAt, archived }: { id: number; expectedUpdatedAt: string; archived: boolean }) {
  const [state, action, pending] = useActionState(changeAccessStatusAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectedUpdatedAt" value={expectedUpdatedAt} />
      <button
        type="submit"
        name="to"
        value={archived ? "ATIVO" : "ARQUIVADO"}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
      >
        {archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
        {archived ? "Reativar" : "Arquivar"}
      </button>
      {state && (
        <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-xs text-success" : "text-xs text-danger"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
