"use client";

// Cadastro e edição de um modelo de suprimento. O saldo não aparece aqui:
// ele só muda por movimentação.
import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { TECHNOLOGY_LABEL, TONER_COLOR_LABEL } from "@/modules/printers/domain/labels";
import { PRINT_TECHNOLOGIES, TONER_COLORS } from "@/modules/printers/domain/schemas";
import { saveSupplyAction } from "../actions";
import { SUPPLY_ORIGIN_LABEL, SUPPLY_TYPE_LABEL } from "../domain/labels";
import { SUPPLY_ORIGINS, SUPPLY_TYPES } from "../domain/schemas";
import type { ManufacturerChoices } from "../queries/catalog";

export type SupplyFormValues = Record<string, string>;
type Choice = [value: string | number, label: string];

export function SupplyForm({ initial, manufacturers }: { initial: SupplyFormValues; manufacturers: ManufacturerChoices }) {
  const [state, action, pending] = useActionState(saveSupplyAction, null);
  const values = state?.values ?? initial;
  const editing = Boolean(initial.id);
  const error = state && !state.ok ? state.field : undefined;

  const text = (name: string, label: string, props: { required?: boolean; maxLength?: number; placeholder?: string; inputMode?: "numeric" } = {}) => (
    <Field label={props.required ? `${label} *` : label} invalid={error === name}>
      <input name={name} defaultValue={values[name] ?? ""} className={inputClass} {...props} />
    </Field>
  );
  const select = (name: string, label: string, choices: Choice[], empty: string | null, required = false) => (
    <Field label={required ? `${label} *` : label} invalid={error === name}>
      <select name={name} required={required} defaultValue={values[name] ?? ""} className={inputClass}>
        {empty !== null && <option value="">{empty}</option>}
        {choices.map(([value, option]) => (
          <option key={value} value={value}>
            {option}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    // A chave remonta os campos com os valores enviados depois de um erro.
    <form key={JSON.stringify(values)} action={action} className="space-y-5">
      {editing && (
        <>
          <input type="hidden" name="id" value={initial.id} />
          <input type="hidden" name="expectedUpdatedAt" value={initial.expectedUpdatedAt} />
        </>
      )}

      <Section title="Identificação">
        {text("name", "Nome", { required: true, maxLength: 100, placeholder: "Ex.: Toner preto 58A" })}
        {select("manufacturerId", "Fabricante", manufacturers.map((m): Choice => [m.id, m.name]), "Escolha o fabricante…", true)}
        {text("code", "Código", { required: true, maxLength: 60, placeholder: "Ex.: CF258A" })}
        {select("type", "Tipo", SUPPLY_TYPES.map((t): Choice => [t, SUPPLY_TYPE_LABEL[t]]), null, true)}
        <p className="text-[11px] text-faint sm:col-span-2">
          Fabricante não está na lista?{" "}
          <Link href="/impressoras/catalogo" className="text-gold hover:underline">
            Cadastre no Catálogo de impressoras
          </Link>
          .
        </p>
      </Section>

      <Section title="Características" hint="Preencha só o que se aplica ao item.">
        {select("color", "Cor (obrigatória para toner e cartucho)", TONER_COLORS.map((c): Choice => [c, TONER_COLOR_LABEL[c]]), "Não se aplica")}
        {select("technology", "Tecnologia", PRINT_TECHNOLOGIES.map((t): Choice => [t, TECHNOLOGY_LABEL[t]]), "Não informada")}
        {select("origin", "Original ou compatível", SUPPLY_ORIGINS.map((o): Choice => [o, SUPPLY_ORIGIN_LABEL[o]]), "Não informado")}
        {text("yieldPages", "Rendimento estimado (páginas)", { inputMode: "numeric" })}
        {text("capacity", "Capacidade", { maxLength: 100, placeholder: "Ex.: alta capacidade, 70 ml" })}
      </Section>

      <Section title="Descrição e observações">
        <div className="sm:col-span-2">{text("description", "Descrição", { maxLength: 200 })}</div>
        <div className="sm:col-span-2">
          <Field label="Observações" invalid={error === "notes"}>
            <textarea name="notes" rows={3} maxLength={5000} defaultValue={values.notes ?? ""} className={`${inputClass} resize-y`} />
          </Field>
        </div>
        {editing && (
          <label className="flex items-center gap-2.5 text-xs text-muted sm:col-span-2">
            <input type="checkbox" name="active" defaultChecked={values.active === "on"} className="size-4 accent-[var(--gold)]" />
            Ativo <span className="text-faint">(inativo continua no histórico, mas não é oferecido em novos vínculos)</span>
          </label>
        )}
      </Section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href={editing ? `/toners/modelos/${initial.id}` : "/toners/modelos"} className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:text-text">
          Cancelar
        </Link>
        <button type="submit" disabled={pending} className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          {pending ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar suprimento"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h3 className="mb-4 flex flex-wrap items-center gap-2 text-sm font-semibold">
        {title}
        {hint && <span className="text-[11px] font-normal text-faint">{hint}</span>}
      </h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
