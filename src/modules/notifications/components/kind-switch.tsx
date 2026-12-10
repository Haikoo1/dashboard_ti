"use client";

import { useState, useTransition } from "react";
import type { NotificationKind } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { setNotificationKindAction } from "../actions";

export function KindSwitch({ kind, label, enabled }: { kind: NotificationKind; label: string; enabled: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const toggle = () =>
    startTransition(async () => {
      const result = await setNotificationKindAction(kind, !enabled).catch(() => ({ ok: false, message: "Sem resposta do servidor. Recarregue a página." }));
      setError(result?.ok ? "" : (result?.message ?? ""));
    });

  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={`Avisar: ${label}`}
        onClick={toggle}
        disabled={pending}
        className={cn(
          "relative h-6 w-11 rounded-full border transition-colors disabled:cursor-wait disabled:opacity-60",
          enabled ? "border-gold bg-gold" : "border-border-strong bg-surface-3",
        )}
      >
        <span aria-hidden className={cn("absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform", enabled ? "translate-x-5 bg-bg" : "bg-muted")} />
      </button>
      <span className="text-[11px] text-faint">{enabled ? "Ligado" : "Desligado"}</span>
      {error && (
        <span role="alert" className="text-[11px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
