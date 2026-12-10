"use client";

// Copia o nome de usuário (não é segredo; não precisa de registro).
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { copyText } from "@/lib/clipboard";

export function CopyUsername({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    setState((await copyText(text)) ? "copied" : "failed");
    setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copiar usuário"
      className="inline-flex items-center gap-1 rounded-md border border-border-strong px-1.5 py-1 text-[11px] text-muted hover:text-text"
    >
      {state === "copied" ? <Check className="size-3 text-success" aria-hidden /> : <Copy className="size-3" aria-hidden />}
      <span aria-live="polite">{state === "copied" ? "Copiado" : state === "failed" ? "Não copiou" : "Copiar"}</span>
    </button>
  );
}
