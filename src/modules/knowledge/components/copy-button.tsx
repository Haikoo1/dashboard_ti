"use client";

// Botão "Copiar" dos blocos de código.
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { copyText } from "@/lib/clipboard";

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    setState((await copyText(text)) ? "copied" : "failed");
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copiar código"
      className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2 py-1 text-[11px] font-medium text-muted hover:text-text"
    >
      {state === "copied" ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      <span aria-live="polite">{state === "copied" ? "Copiado" : state === "failed" ? "Não foi possível copiar" : "Copiar"}</span>
    </button>
  );
}
