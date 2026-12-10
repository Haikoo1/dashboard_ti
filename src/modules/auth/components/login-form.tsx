"use client";

import { useActionState } from "react";
import { inputClass } from "@/components/ui/form-dialog";
import { loginAction } from "../actions";

export function LoginForm() {
  const [result, action, pending] = useActionState(loginAction, null);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-muted">Usuário</span>
        <input name="user" autoComplete="username" autoCapitalize="none" spellCheck={false} required className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-muted">Senha</span>
        <input name="password" type="password" autoComplete="current-password" required maxLength={200} className={inputClass} />
      </label>
      {result && (
        <p role="alert" className="text-xs text-danger">
          {result.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-bg transition-colors hover:bg-gold-bright disabled:opacity-50"
      >
        {pending ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
