"use client";

// Formulários de toner e de compatibilidade, usados no catálogo e na aba Suprimentos.
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { saveCompatibilityAction, saveTonerModelAction } from "../actions";
import { TONER_COLOR_LABEL } from "../domain/labels";
import { TONER_COLORS } from "../domain/schemas";
import type { Catalog } from "../queries/catalog";
import { ActiveCheckbox, type DialogProps } from "./catalog-parts";

type Toner = Catalog["toners"][number];
type Link = Catalog["compatibilities"][number];
type Named = { id: number; name: string; manufacturer: { name: string } };
type TonerChoice = Pick<Toner, "id" | "code" | "color" | "manufacturer">;

export const tonerName = (t: { code: string; manufacturer: { name: string } }) => `${t.manufacturer.name} ${t.code}`;
export const modelName = (m: { name: string; manufacturer: { name: string } }) => `${m.manufacturer.name} ${m.name}`;

export function TonerDialog({ toner, manufacturers, trigger, onSuccess }: DialogProps & { toner?: Toner; manufacturers: Catalog["manufacturers"] }) {
  const stored: Record<string, string> = toner
    ? {
        manufacturerId: String(toner.manufacturerId),
        code: toner.code,
        color: toner.color,
        description: toner.description ?? "",
        yieldPages: toner.yieldPages?.toString() ?? "",
      }
    : {};
  return (
    <FormDialog title={toner ? `Editar ${toner.code}` : "Novo toner"} trigger={trigger} action={saveTonerModelAction} submitLabel={toner ? "Salvar alterações" : "Cadastrar"} onSuccess={onSuccess}>
      {({ errorField, values }) => {
        const v = values ?? stored;
        return (
          <div key={JSON.stringify(v)} className="space-y-4">
            {toner && <input type="hidden" name="id" value={toner.id} />}
            <Field label="Fabricante" invalid={errorField === "manufacturerId"}>
              <select name="manufacturerId" required defaultValue={v.manufacturerId ?? ""} className={inputClass}>
                <option value="">Escolha…</option>
                {manufacturers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Código do toner" invalid={errorField === "code"}>
                <input name="code" required maxLength={60} defaultValue={v.code} placeholder="Ex.: CF258A" className={inputClass} />
              </Field>
              <Field label="Cor" invalid={errorField === "color"}>
                <select name="color" required defaultValue={v.color ?? ""} className={inputClass}>
                  <option value="">Escolha…</option>
                  {TONER_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {TONER_COLOR_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Descrição (opcional)" invalid={errorField === "description"}>
              <input name="description" maxLength={200} defaultValue={v.description} className={inputClass} />
            </Field>
            <Field label="Rendimento em páginas (opcional)" invalid={errorField === "yieldPages"}>
              <input name="yieldPages" inputMode="numeric" defaultValue={v.yieldPages} className={inputClass} />
            </Field>
            {toner && <ActiveCheckbox checked={values ? values.active === "on" : toner.active} />}
          </div>
        );
      }}
    </FormDialog>
  );
}

type CompatibilityProps = DialogProps & {
  /** Vínculo existente: edita observação e situação. Ausente: cria um novo. */
  link?: Link;
  printerModels?: Named[];
  /** Modelo de impressora já definido (aba Suprimentos). */
  printerModel?: Named;
  toners?: TonerChoice[];
};

export function CompatibilityDialog({ link, printerModels = [], printerModel, toners = [], trigger, onSuccess }: CompatibilityProps) {
  const title = link ? "Editar compatibilidade" : "Novo toner compatível";
  return (
    <FormDialog title={title} trigger={trigger} action={saveCompatibilityAction} submitLabel={link ? "Salvar alterações" : "Registrar"} onSuccess={onSuccess}>
      {({ errorField, values }) => {
        const v: Record<string, string> = values ?? { notes: link?.notes ?? "" };
        return (
          <div key={JSON.stringify(v)} className="space-y-4">
            {link ? (
              <>
                <input type="hidden" name="id" value={link.id} />
                <p className="text-xs text-muted">
                  Toner <strong className="text-text">{tonerName(link.tonerModel)}</strong> no modelo <strong className="text-text">{modelName(link.printerModel)}</strong>.
                </p>
              </>
            ) : (
              <>
                {printerModel ? (
                  <>
                    <input type="hidden" name="printerModelId" value={printerModel.id} />
                    <p className="text-xs text-muted">
                      Vale para <strong className="text-text">todas as impressoras do modelo {modelName(printerModel)}</strong>.
                    </p>
                  </>
                ) : (
                  <Field label="Modelo de impressora" invalid={errorField === "printerModelId"}>
                    <select name="printerModelId" required defaultValue={v.printerModelId ?? ""} className={inputClass}>
                      <option value="">Escolha…</option>
                      {printerModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {modelName(m)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field label="Toner" invalid={errorField === "tonerModelId"}>
                  <select name="tonerModelId" required defaultValue={v.tonerModelId ?? ""} className={inputClass}>
                    <option value="">Escolha…</option>
                    {toners.map((t) => (
                      <option key={t.id} value={t.id}>
                        {tonerName(t)} · {TONER_COLOR_LABEL[t.color]}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Observação (opcional)" invalid={errorField === "notes"}>
              <input name="notes" maxLength={300} defaultValue={v.notes} placeholder="Ex.: alta capacidade" className={inputClass} />
            </Field>
            {link && (
              <label className="flex items-center gap-2.5 text-xs text-muted">
                <input type="checkbox" name="active" defaultChecked={values ? values.active === "on" : link.active} className="size-4 accent-[var(--gold)]" />
                Compatibilidade ativa <span className="text-faint">(desmarque para desfazer; o registro é mantido)</span>
              </label>
            )}
          </div>
        );
      }}
    </FormDialog>
  );
}
