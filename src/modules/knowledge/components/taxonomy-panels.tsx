"use client";

// Categorias, tipos de conteúdo e tags: lista e, para administradores, cadastro e edição.
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/modules/people/components/panel-parts";
import { ActiveCheckbox, Panel, Row, editTrigger, newTrigger, type DialogProps } from "@/modules/printers/components/catalog-parts";
import { saveCategoryAction, saveTagAction, saveTypeAction } from "../actions";

type Category = { id: number; name: string; description: string | null; sortOrder: number; active: boolean; _count: { articles: number } };
type Type = { id: number; name: string; sortOrder: number; active: boolean; _count: { articles: number } };
type Tag = { id: number; name: string; displayName: string; active: boolean; _count: { articles: number } };

function useNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  const box = notice && (
    <div className="overflow-hidden rounded-xl border border-border">
      <Notice message={notice} onClose={() => setNotice(null)} />
    </div>
  );
  return { setNotice, box };
}

export function CategoriesPanel({ items, canEdit }: { items: Category[]; canEdit: boolean }) {
  const { setNotice, box } = useNotice();
  return (
    <div className="space-y-4">
      {box}
      <Panel
        title="Categorias"
        action={canEdit && <CategoryDialog trigger={newTrigger("Nova categoria")} onSuccess={setNotice} />}
        empty={items.length === 0 ? "Nenhuma categoria cadastrada." : null}
        head={["Categoria", "Descrição", "Ordem", "Artigos", "Situação"]}
      >
        {items.map((c) => (
          <Row key={c.id} active={c.active} cells={[c.name, c.description ?? "—", c.sortOrder, c._count.articles]}>
            {canEdit && <CategoryDialog category={c} trigger={editTrigger(c.name)} onSuccess={setNotice} />}
          </Row>
        ))}
      </Panel>
    </div>
  );
}

function CategoryDialog({ category, trigger, onSuccess }: DialogProps & { category?: Category }) {
  return (
    <FormDialog
      title={category ? "Editar categoria" : "Nova categoria"}
      trigger={trigger}
      action={saveCategoryAction}
      submitLabel={category ? "Salvar" : "Cadastrar"}
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <>
          {category && <input type="hidden" name="id" value={category.id} />}
          <Field label="Nome *" invalid={errorField === "name"}>
            <input name="name" required maxLength={80} defaultValue={values?.name ?? category?.name ?? ""} className={inputClass} />
          </Field>
          <Field label="Descrição" invalid={errorField === "description"}>
            <input name="description" maxLength={300} defaultValue={values?.description ?? category?.description ?? ""} className={inputClass} />
          </Field>
          <Field label="Ordem na lista" invalid={errorField === "sortOrder"}>
            <input name="sortOrder" inputMode="numeric" defaultValue={values?.sortOrder ?? String(category?.sortOrder ?? 0)} className={inputClass} />
          </Field>
          {category && <ActiveCheckbox checked={values ? values.active === "on" : category.active} />}
        </>
      )}
    </FormDialog>
  );
}

export function TypesPanel({ items, canEdit }: { items: Type[]; canEdit: boolean }) {
  const { setNotice, box } = useNotice();
  return (
    <div className="space-y-4">
      {box}
      <Panel
        title="Tipos de conteúdo"
        action={canEdit && <TypeDialog trigger={newTrigger("Novo tipo")} onSuccess={setNotice} />}
        empty={items.length === 0 ? "Nenhum tipo cadastrado." : null}
        head={["Tipo", "Ordem", "Artigos", "Situação"]}
      >
        {items.map((t) => (
          <Row key={t.id} active={t.active} cells={[t.name, t.sortOrder, t._count.articles]}>
            {canEdit && <TypeDialog type={t} trigger={editTrigger(t.name)} onSuccess={setNotice} />}
          </Row>
        ))}
      </Panel>
    </div>
  );
}

function TypeDialog({ type, trigger, onSuccess }: DialogProps & { type?: Type }) {
  return (
    <FormDialog title={type ? "Editar tipo" : "Novo tipo"} trigger={trigger} action={saveTypeAction} submitLabel={type ? "Salvar" : "Cadastrar"} onSuccess={onSuccess}>
      {({ errorField, values }) => (
        <>
          {type && <input type="hidden" name="id" value={type.id} />}
          <Field label="Nome *" invalid={errorField === "name"}>
            <input name="name" required maxLength={60} defaultValue={values?.name ?? type?.name ?? ""} className={inputClass} />
          </Field>
          <Field label="Ordem na lista" invalid={errorField === "sortOrder"}>
            <input name="sortOrder" inputMode="numeric" defaultValue={values?.sortOrder ?? String(type?.sortOrder ?? 0)} className={inputClass} />
          </Field>
          {type && <ActiveCheckbox checked={values ? values.active === "on" : type.active} />}
        </>
      )}
    </FormDialog>
  );
}

export function TagsPanel({ items, canEdit }: { items: Tag[]; canEdit: boolean }) {
  const { setNotice, box } = useNotice();
  return (
    <div className="space-y-4">
      {box}
      <Panel
        title="Tags"
        action={<span className="text-xs text-faint">As tags são criadas ao escrever um artigo.</span>}
        empty={items.length === 0 ? "Nenhuma tag ainda." : null}
        head={["Tag", "Forma única", "Artigos", "Situação"]}
      >
        {items.map((t) => (
          <Row key={t.id} active={t.active} cells={[t.displayName, t.name, t._count.articles]}>
            {canEdit && <TagDialog tag={t} trigger={editTrigger(t.displayName)} onSuccess={setNotice} />}
          </Row>
        ))}
      </Panel>
    </div>
  );
}

function TagDialog({ tag, trigger, onSuccess }: DialogProps & { tag: Tag }) {
  return (
    <FormDialog title="Editar tag" description="Renomear atualiza todos os artigos que usam a tag." trigger={trigger} action={saveTagAction} submitLabel="Salvar" onSuccess={onSuccess}>
      {({ errorField, values }) => (
        <>
          <input type="hidden" name="id" value={tag.id} />
          <Field label="Nome *" invalid={errorField === "displayName"}>
            <input name="displayName" required maxLength={40} defaultValue={values?.displayName ?? tag.displayName} className={inputClass} />
          </Field>
          <ActiveCheckbox checked={values ? values.active === "on" : tag.active} />
        </>
      )}
    </FormDialog>
  );
}
