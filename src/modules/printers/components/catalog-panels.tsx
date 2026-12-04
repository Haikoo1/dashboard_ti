"use client";

// Catálogo: modelos de impressora, toners, compatibilidade e fabricantes, com cadastro e edição (administradores).
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/modules/people/components/panel-parts";
import { saveManufacturerAction, savePrinterModelAction } from "../actions";
import { KIND_LABEL, TECHNOLOGY_LABEL, TONER_COLOR_LABEL, colorLabel } from "../domain/labels";
import { PRINTER_KINDS, PRINT_TECHNOLOGIES } from "../domain/schemas";
import type { Catalog } from "../queries/catalog";
import { ActiveCheckbox, Panel, Row, editTrigger, newTrigger, type DialogProps } from "./catalog-parts";
import { CompatibilityDialog, TonerDialog, modelName, tonerName } from "./toner-dialogs";

type Manufacturer = Catalog["manufacturers"][number];
type Model = Catalog["models"][number];
type Choice = [value: string | number, label: string];

export function CatalogPanels({ catalog, canEdit }: { catalog: Catalog; canEdit: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const active = catalog.manufacturers.filter((m) => m.active);
  const linkableModels = catalog.models.filter((m) => m.active && m.manufacturer.active);
  const linkableToners = catalog.toners.filter((t) => t.active && t.manufacturer.active);
  return (
    <div className="space-y-5">
      {notice && (
        <div className="overflow-hidden rounded-xl border border-border">
          <Notice message={notice} onClose={() => setNotice(null)} />
        </div>
      )}
      <Panel
        title="Modelos de impressora"
        action={canEdit && active.length > 0 && <ModelDialog manufacturers={active} trigger={newTrigger("Novo modelo")} onSuccess={setNotice} />}
        empty={catalog.models.length === 0 ? "Nenhum modelo cadastrado. Cadastre primeiro o fabricante." : null}
        head={["Fabricante", "Modelo", "Tipo", "Tecnologia", "Cor", "Impressoras", "Situação"]}
      >
        {catalog.models.map((m) => (
          <Row
            key={m.id}
            active={m.active}
            cells={[m.manufacturer.name, m.name, m.kind ? KIND_LABEL[m.kind] : "—", m.technology ? TECHNOLOGY_LABEL[m.technology] : "—", colorLabel(m.color), m._count.printers]}
          >
            {canEdit && (
              <ModelDialog model={m} manufacturers={catalog.manufacturers.filter((f) => f.active || f.id === m.manufacturerId)} trigger={editTrigger(m.name)} onSuccess={setNotice} />
            )}
          </Row>
        ))}
      </Panel>
      <Panel
        title="Modelos de toner"
        action={canEdit && active.length > 0 && <TonerDialog manufacturers={active} trigger={newTrigger("Novo toner")} onSuccess={setNotice} />}
        empty={catalog.toners.length === 0 ? "Nenhum toner cadastrado." : null}
        head={["Fabricante", "Código", "Cor", "Descrição", "Rendimento", "Modelos compatíveis", "Situação"]}
      >
        {catalog.toners.map((t) => (
          <Row
            key={t.id}
            active={t.active}
            cells={[t.manufacturer.name, t.code, TONER_COLOR_LABEL[t.color], t.description ?? "—", t.yieldPages ? `${t.yieldPages.toLocaleString("pt-BR")} páginas` : "—", t._count.printers]}
          >
            {canEdit && (
              <TonerDialog toner={t} manufacturers={catalog.manufacturers.filter((f) => f.active || f.id === t.manufacturerId)} trigger={editTrigger(t.code)} onSuccess={setNotice} />
            )}
          </Row>
        ))}
      </Panel>
      <Panel
        title="Compatibilidade de toner"
        action={
          canEdit && linkableModels.length > 0 && linkableToners.length > 0 && (
            <CompatibilityDialog printerModels={linkableModels} toners={linkableToners} trigger={newTrigger("Nova compatibilidade")} onSuccess={setNotice} />
          )
        }
        empty={catalog.compatibilities.length === 0 ? "Nenhuma compatibilidade registrada. Cadastre o modelo de impressora e o toner." : null}
        head={["Modelo de impressora", "Toner", "Observação", "Situação"]}
      >
        {catalog.compatibilities.map((c) => (
          <Row key={c.id} active={c.active} cells={[modelName(c.printerModel), tonerName(c.tonerModel), c.notes ?? "—"]}>
            {canEdit && <CompatibilityDialog link={c} trigger={editTrigger(`compatibilidade de ${tonerName(c.tonerModel)} com ${modelName(c.printerModel)}`)} onSuccess={setNotice} />}
          </Row>
        ))}
      </Panel>
      <Panel
        title="Fabricantes"
        action={canEdit && <ManufacturerDialog trigger={newTrigger("Novo fabricante")} onSuccess={setNotice} />}
        empty={catalog.manufacturers.length === 0 ? "Nenhum fabricante cadastrado (ex.: HP, Brother, Epson)." : null}
        head={["Fabricante", "Modelos", "Situação"]}
      >
        {catalog.manufacturers.map((m) => (
          <Row key={m.id} active={m.active} cells={[m.name, m._count.printerModels]}>
            {canEdit && <ManufacturerDialog manufacturer={m} trigger={editTrigger(m.name)} onSuccess={setNotice} />}
          </Row>
        ))}
      </Panel>
    </div>
  );
}

function ManufacturerDialog({ manufacturer, trigger, onSuccess }: DialogProps & { manufacturer?: Manufacturer }) {
  return (
    <FormDialog
      title={manufacturer ? `Editar ${manufacturer.name}` : "Novo fabricante"}
      trigger={trigger}
      action={saveManufacturerAction}
      submitLabel={manufacturer ? "Salvar alterações" : "Cadastrar"}
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <div key={JSON.stringify(values ?? manufacturer)} className="space-y-4">
          {manufacturer && <input type="hidden" name="id" value={manufacturer.id} />}
          <Field label="Nome do fabricante" invalid={errorField === "name"}>
            <input name="name" required autoFocus minLength={2} maxLength={100} defaultValue={values?.name ?? manufacturer?.name} className={inputClass} />
          </Field>
          {manufacturer && <ActiveCheckbox checked={values ? values.active === "on" : manufacturer.active} />}
        </div>
      )}
    </FormDialog>
  );
}

function ModelDialog({ model, manufacturers, trigger, onSuccess }: DialogProps & { model?: Model; manufacturers: Manufacturer[] }) {
  const stored: Record<string, string> = model
    ? {
        manufacturerId: String(model.manufacturerId),
        name: model.name,
        kind: model.kind ?? "",
        technology: model.technology ?? "",
        color: model.color === null ? "" : model.color ? "sim" : "nao",
        features: model.features ?? "",
      }
    : {};
  return (
    <FormDialog title={model ? `Editar ${model.name}` : "Novo modelo"} trigger={trigger} action={savePrinterModelAction} submitLabel={model ? "Salvar alterações" : "Cadastrar"} onSuccess={onSuccess}>
      {({ errorField, values }) => {
        const v = values ?? stored;
        const select = (name: string, label: string, choices: Choice[], empty: string) => (
          <Field label={label} invalid={errorField === name}>
            <select name={name} defaultValue={v[name] ?? ""} className={inputClass}>
              <option value="">{empty}</option>
              {choices.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        );
        return (
          <div key={JSON.stringify(v)} className="space-y-4">
            {model && <input type="hidden" name="id" value={model.id} />}
            {select("manufacturerId", "Fabricante", manufacturers.map((m): Choice => [m.id, m.name]), "Escolha…")}
            <Field label="Nome do modelo" invalid={errorField === "name"}>
              <input name="name" required maxLength={100} defaultValue={v.name} className={inputClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              {select("kind", "Tipo", PRINTER_KINDS.map((k): Choice => [k, KIND_LABEL[k]]), "Não informado")}
              {select("technology", "Tecnologia", PRINT_TECHNOLOGIES.map((t): Choice => [t, TECHNOLOGY_LABEL[t]]), "Não informada")}
              {select("color", "Cor", [["sim", "Colorida"], ["nao", "Monocromática"]], "Não informado")}
            </div>
            <Field label="Capacidade e características" invalid={errorField === "features"}>
              <textarea name="features" rows={3} maxLength={5000} defaultValue={v.features} className={`${inputClass} resize-y`} />
            </Field>
            {model && <ActiveCheckbox checked={values ? values.active === "on" : model.active} />}
          </div>
        );
      }}
    </FormDialog>
  );
}
