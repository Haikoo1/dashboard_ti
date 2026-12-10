"use client";

// Formulário de cadastro e edição do acesso. Na criação pode levar a senha (se o ambiente permitir);
// na edição a senha é tratada na tela do acesso, com registro próprio.
import Link from "next/link";
import { useActionState } from "react";
import { Field, inputClass, keepFieldsOnError } from "@/components/ui/form-dialog";
import { saveAccessAction } from "../actions";
import { SecretInput } from "./secret-input";
import { ACCESS_VISIBILITIES, VISIBILITY_LABEL } from "../domain/rules";

export type AccessFormValues = {
  id?: string;
  name?: string;
  url?: string;
  username?: string;
  description?: string;
  notes?: string;
  categoryId?: string;
  visibility?: string;
  expectedUpdatedAt?: string;
};

type Props = {
  initial: AccessFormValues;
  categories: { id: number; name: string; active: boolean }[];
  /** Mostra o campo de senha (só no cadastro e só se o ambiente aceita senha). */
  askSecret: boolean;
  cancelHref: string;
};

export function AccessForm({ initial, categories, askSecret, cancelHref }: Props) {
  const [state, action, pending] = useActionState(saveAccessAction, null);
  const failed = state && !state.ok ? state : null;
  // Depois de um erro, o que a pessoa já digitou volta ao formulário (menos a senha, que o servidor não devolve).
  const v = (key: keyof AccessFormValues) => failed?.values?.[key] ?? initial[key] ?? "";
  const invalid = (field: string) => failed?.field === field;

  return (
    <form action={action} onReset={keepFieldsOnError(state)} className="space-y-5">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {initial.expectedUpdatedAt && <input type="hidden" name="expectedUpdatedAt" value={initial.expectedUpdatedAt} />}

      <div className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 sm:p-5">
        <div className="sm:col-span-2">
          <Field label="Nome *" invalid={invalid("name")}>
            <input name="name" required maxLength={150} defaultValue={v("name")} className={inputClass} />
          </Field>
        </div>
        <Field label="Categoria *" invalid={invalid("categoryId")}>
          <select name="categoryId" required defaultValue={v("categoryId")} className={inputClass}>
            <option value="">Escolha…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.active ? "" : " (inativa)"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quem pode ler *" invalid={invalid("visibility")} hint="Técnicos só veem os acessos da equipe de TI.">
          <select name="visibility" defaultValue={v("visibility") || "EQUIPE_TI"} className={inputClass}>
            {ACCESS_VISIBILITIES.map((o) => (
              <option key={o} value={o}>
                {VISIBILITY_LABEL[o]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field
            label="Endereço"
            invalid={invalid("url")}
            hint="Site, servidor ou IP (https://painel.exemplo.local, 10.0.0.5:8080). Não coloque usuário, senha nem token no endereço (como ?token=...): o endereço aparece em listas."
          >
            <input name="url" maxLength={500} defaultValue={v("url")} autoComplete="off" className={inputClass} />
          </Field>
        </div>
        <Field label="Usuário / login" invalid={invalid("username")}>
          <input name="username" maxLength={200} defaultValue={v("username")} autoComplete="off" className={inputClass} />
        </Field>
        <Field label="Descrição" invalid={invalid("description")}>
          <input name="description" maxLength={500} defaultValue={v("description")} className={inputClass} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Observações" invalid={invalid("notes")} hint="Texto livre. Não cole senhas aqui: este campo não é cifrado e a busca não o lê.">
            <textarea name="notes" rows={4} maxLength={2000} defaultValue={v("notes")} className={inputClass} />
          </Field>
        </div>
        {askSecret && (
          <div className="sm:col-span-2">
            <Field label="Senha" invalid={invalid("secret")} hint="Opcional. Fica cifrada no banco e só aparece quando alguém clica em Mostrar ou Copiar (cada uso é registrado).">
              <SecretInput />
            </Field>
            {failed && <p className="mt-1 text-[11px] text-faint">Por segurança, a senha não volta ao formulário: digite de novo.</p>}
          </div>
        )}
      </div>

      {failed && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {failed.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href={cancelHref} prefetch={false} className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text">
          Cancelar
        </Link>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright disabled:opacity-50"
        >
          {pending ? "Salvando…" : initial.id ? "Salvar" : "Cadastrar"}
        </button>
      </div>
    </form>
  );
}
