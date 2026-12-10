"use client";

import { Check, CheckCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { markAllNotificationsReadAction, markNotificationReadAction, type NotificationResult } from "../actions";
import { LIST_ID } from "./list-id";

export function MarkReadButton({ id, title }: { id: number; title: string }) {
  return (
    <ReadButton action={() => markNotificationReadAction(id)} label={`Marcar como lida: ${title}`}>
      <Check className="size-3.5" aria-hidden />
      Marcar como lida
    </ReadButton>
  );
}

export function MarkAllReadButton() {
  return (
    <ReadButton action={markAllNotificationsReadAction}>
      <CheckCheck className="size-3.5" aria-hidden />
      Marcar todas como lidas
    </ReadButton>
  );
}

function ReadButton({ action, label, children }: { action: () => Promise<NotificationResult>; label?: string; children: React.ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const run = () =>
    startTransition(async () => {
      const result = await action().catch(() => ({ ok: false, message: "Sem resposta do servidor. Recarregue a página." }));
      setError(result?.ok ? "" : (result?.message ?? ""));
      // Quem usa o teclado continua na lista, em vez de voltar ao topo da página.
      if (result?.ok) document.getElementById(LIST_ID)?.focus({ preventScroll: true });
    });

  return (
    <span className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        aria-label={label}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:cursor-wait disabled:opacity-60"
      >
        {children}
      </button>
      {error && (
        <span role="alert" className="text-[11px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
