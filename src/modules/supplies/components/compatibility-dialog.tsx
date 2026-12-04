"use client";

// Registro e edição de compatibilidade. Usado na página do suprimento, na aba
// Suprimentos da impressora e no catálogo de impressoras.
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import type { TonerColor } from "@/generated/prisma/enums";
import type { DialogProps } from "@/modules/printers/components/catalog-parts";
import { tonerColorLabel } from "@/modules/printers/domain/labels";
import { saveCompatibilityAction } from "../actions";

type Named = { id: number; name: string; manufacturer: { name: string } };
type SupplyChoice = { id: number; code: string; color: TonerColor | null; manufacturer: { name: string } };
type Link = {
  id: number;
  active: boolean;
  notes: string | null;
  tonerModel: { code: string; manufacturer: { name: string } };
  printerModel: { name: string; manufacturer: { name: string } };
};

export const tonerName = (t: { code: string; manufacturer: { name: string } }) => `${t.manufacturer.name} ${t.code}`;
export const modelName = (m: { name: string; manufacturer: { name: string } }) => `${m.manufacturer.name} ${m.name}`;

type Props = DialogProps & {
  /** Vínculo existente: edita observação e situação. Ausente: cria um novo. */
  link?: Link;
  printerModels?: Named[];
  /** Modelo de impressora já definido (aba Suprimentos). */
  printerModel?: Named;
  toners?: SupplyChoice[];
  /** Suprimento já definido (página do suprimento). */
  toner?: SupplyChoice;
};

export function CompatibilityDialog({ link, printerModels = [], printerModel, toners = [], toner, trigger, onSuccess }: Props) {
  const title = link ? "Editar compatibilidade" : "Nova compatibilidade";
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
                  Suprimento <strong className="text-text">{tonerName(link.tonerModel)}</strong> no modelo <strong className="text-text">{modelName(link.printerModel)}</strong>.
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
                {toner ? (
                  <>
                    <input type="hidden" name="tonerModelId" value={toner.id} />
                    <p className="text-xs text-muted">
                      Suprimento <strong className="text-text">{tonerName(toner)}</strong>.
                    </p>
                  </>
                ) : (
                  <Field label="Suprimento" invalid={errorField === "tonerModelId"}>
                    <select name="tonerModelId" required defaultValue={v.tonerModelId ?? ""} className={inputClass}>
                      <option value="">Escolha…</option>
                      {toners.map((t) => (
                        <option key={t.id} value={t.id}>
                          {tonerName(t)} · {tonerColorLabel(t.color)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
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
