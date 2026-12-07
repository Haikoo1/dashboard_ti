"use client";

// Cadastro e edição de um artigo. O conteúdo é Markdown em texto simples.
import Link from "next/link";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { saveArticleAction } from "../actions";
import { VISIBILITIES, VISIBILITY_LABEL } from "../domain/rules";
import type { EquipmentChoices } from "../queries/equipment";
import { EquipmentPicker } from "./equipment-picker";
import { MarkdownToolbar } from "./markdown-toolbar";
import { MarkdownView } from "./markdown-view";

export type ArticleFormValues = Record<string, string>;
type Choice = { id: number; name: string };

type Props = {
  initial: ArticleFormValues;
  types: Choice[];
  categories: Choice[];
  /** Tags já cadastradas, para sugerir ao digitar. */
  tagSuggestions: string[];
  equipment: EquipmentChoices;
  isAdmin: boolean;
  /** Já foi publicado: a alteração gera versão e pede o resumo da mudança. */
  versioned: boolean;
};

export function ArticleForm({ initial, types, categories, tagSuggestions, equipment, isAdmin, versioned }: Props) {
  const [state, action, pending] = useActionState(saveArticleAction, null);
  const values = state?.values ?? initial;
  const editing = Boolean(initial.id);
  const error = state && !state.ok ? state.field : undefined;
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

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
        <div className="sm:col-span-2">
          <Field label="Título *" invalid={error === "title"}>
            <input name="title" defaultValue={values.title ?? ""} maxLength={200} required className={inputClass} placeholder="Ex.: Como trocar o toner da HP M404" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Resumo *" hint="Aparece nas listas e na pesquisa." invalid={error === "summary"}>
            <textarea name="summary" rows={2} maxLength={500} required defaultValue={values.summary ?? ""} className={`${inputClass} resize-y`} />
          </Field>
        </div>
        <Field label="Categoria *" invalid={error === "categoryId"}>
          <select name="categoryId" required defaultValue={values.categoryId ?? ""} className={inputClass}>
            <option value="">Escolha…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tipo de conteúdo *" invalid={error === "typeId"}>
          <select name="typeId" required defaultValue={values.typeId ?? ""} className={inputClass}>
            <option value="">Escolha…</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Conteúdo" hint="Use a barra para formatar. Blocos de código preservam a formatação e ganham botão de copiar na leitura.">
        <div className="flex gap-1 sm:col-span-2" role="tablist" aria-label="Modo do editor">
          <ModeButton active={preview === null} onClick={() => setPreview(null)}>
            Escrever
          </ModeButton>
          <ModeButton active={preview !== null} onClick={() => setPreview(contentRef.current?.value ?? "")}>
            Pré-visualizar
          </ModeButton>
        </div>
        <div className="sm:col-span-2">
          <Field label="Texto *" invalid={error === "content"}>
            <span className={preview === null ? "block" : "hidden"}>
              <MarkdownToolbar target={contentRef} />
              <textarea
                ref={contentRef}
                name="content"
                rows={18}
                required
                defaultValue={values.content ?? ""}
                spellCheck
                className={`${inputClass} min-h-60 resize-y rounded-t-none font-mono text-[13px] leading-relaxed`}
              />
            </span>
          </Field>
        </div>
        {preview !== null && (
          <div className="min-h-60 rounded-lg border border-border-strong bg-surface-2 p-4 sm:col-span-2">
            {preview.trim() ? <MarkdownView source={preview} /> : <p className="text-xs text-faint">Nada para mostrar ainda. Escreva o texto na aba Escrever.</p>}
          </div>
        )}
      </Section>

      <Section title="Classificação e leitura">
        <div className="sm:col-span-2">
          <Field label="Tags" hint="Separe por vírgula. Tags já existentes são reaproveitadas (Wi-Fi e wifi são a mesma)." invalid={error === "tags"}>
            <input name="tags" defaultValue={values.tags ?? ""} list="kb-tags" className={inputClass} placeholder="Ex.: toner, hp, troca" />
          </Field>
          <datalist id="kb-tags">
            {tagSuggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-2">
          <Field label="Palavras-chave" hint="Termos extras para a pesquisa (sinônimos, nomes de modelos)." invalid={error === "keywords"}>
            <input name="keywords" defaultValue={values.keywords ?? ""} maxLength={300} className={inputClass} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="PRs relacionados" hint="Números separados por vírgula (ex.: PR-2026-0051). Só consulta: o PR não é alterado." invalid={error === "tickets"}>
            <input name="tickets" defaultValue={values.tickets ?? ""} className={inputClass} placeholder="PR-2026-0051, PR-2026-0062" />
          </Field>
          {values.fromSolution === "1" && <input type="hidden" name="fromSolution" value="1" />}
        </div>
        <Field label="Quem pode ler (depois de publicado) *" invalid={error === "visibility"}>
          <select name="visibility" defaultValue={values.visibility ?? "EQUIPE_TI"} className={inputClass}>
            {VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {VISIBILITY_LABEL[v]}
              </option>
            ))}
          </select>
        </Field>
        {isAdmin && (
          <label className="flex items-center gap-2.5 self-end pb-2 text-xs text-muted">
            <input type="checkbox" name="featured" defaultChecked={values.featured === "on"} className="size-4 accent-[var(--gold)]" />
            Destacar na página inicial
          </label>
        )}
        {versioned && (
          <div className="sm:col-span-2">
            <Field label="O que mudou" hint="Fica registrado na versão." invalid={error === "changeNote"}>
              <input name="changeNote" maxLength={300} className={inputClass} placeholder="Ex.: corrige o passo 3" />
            </Field>
          </div>
        )}
      </Section>

      <Section title="Equipamentos relacionados" hint="Opcional. O artigo aparece nas telas dessas impressoras, modelos, toners e fabricantes. Só consulta: os cadastros não são alterados.">
        <div className="sm:col-span-2">
          <EquipmentPicker choices={equipment} initial={values} />
        </div>
      </Section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href="/base-conhecimento" className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:text-text">
          Cancelar
        </Link>
        <button type="submit" disabled={pending} className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          {pending ? "Salvando…" : editing ? "Salvar alterações" : "Salvar rascunho"}
        </button>
      </div>
    </form>
  );
}

function ModeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={active ? "rounded-lg bg-gold-soft px-3 py-1.5 text-xs font-semibold text-gold-bright ring-1 ring-gold-line" : "rounded-lg px-3 py-1.5 text-xs font-medium text-muted hover:text-text"}
    >
      {children}
    </button>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-faint">{hint}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
