"use client";

// Campo de senha do cofre. Não usa type="password": os gerenciadores de senha do navegador
// (Chrome, Edge, Firefox) detectam esse tipo, oferecem "Salvar senha" e acabam guardando a
// credencial de terceiros fora da cifra e da auditoria do cofre, às vezes sincronizada na nuvem.
// O mascaramento é feito por CSS e o campo é marcado para os gerenciadores ignorarem.
import type { CSSProperties } from "react";
import { inputClass } from "@/components/ui/form-dialog";
import { cn } from "@/lib/cn";

const MASK = { WebkitTextSecurity: "disc" } as CSSProperties;

export function SecretInput({ name = "secret", required = false, className }: { name?: string; required?: boolean; className?: string }) {
  return (
    <input
      name={name}
      type="text"
      required={required}
      // data-secret: o formulário esvazia o campo depois de um erro e ao fechar o diálogo.
      data-secret=""
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      data-1p-ignore
      data-lpignore="true"
      data-bwignore="true"
      data-form-type="other"
      style={MASK}
      className={cn(inputClass, "font-mono", className)}
    />
  );
}
