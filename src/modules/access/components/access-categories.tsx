"use client";

// Categorias do cofre: todos da equipe de TI veem; só administradores cadastram e editam.
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/modules/people/components/panel-parts";
import { ActiveCheckbox, Panel, Row, editTrigger, newTrigger, type DialogProps } from "@/modules/printers/components/catalog-parts";
import { saveAccessCategoryAction } from "../actions";

type Category = { id: number; name: string; description: string | null; sortOrder: number; active: boolean; _count: { accesses: number } };

export function AccessCategoriesPanel({ items, canEdit }: { items: Category[]; canEdit: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {notice && (
        <div className="overflow-hidden rounded-xl border border-border">
          <Notice message={notice} onClose={() => setNotice(null)} />
        </div>
      )}
      <Panel
        title="Categorias de acesso"
        action={canEdit && <CategoryDialog trigger={newTrigger("Nova categoria")} onSuccess={setNotice} />}
        empty={items.length === 0 ? "Nenhuma categoria cadastrada." : null}
        head={["Categoria", "Descrição", "Ordem", "Acessos ativos"]}
      >
        {items.map((c) => (
          <Row key={c.id} active={c.active} cells={[c.name, c.description ?? "—", c.sortOrder, c._count.accesses]}>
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
      action={saveAccessCategoryAction}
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
