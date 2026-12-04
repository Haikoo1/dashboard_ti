"use client";

// Registro de movimentação. O formulário só pede o que o tipo escolhido exige.
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { newTrigger } from "@/modules/printers/components/catalog-parts";
import { saveMovementAction } from "../actions";
import { DISCARD_REASONS, DISCARD_REASON_LABEL, MANUAL_TYPES, MOVEMENT_LABEL, requiresActiveSupply, requiresReason, type ManualType } from "../domain/movements";
import { unitLabel } from "../domain/stock";
import type { MovementSupplyChoices } from "../queries/movements";

type Target = { id: number; active: boolean; stock: { quantity: number; unit: string } | null };
type Props = {
  /** Fixo na página do suprimento; na página de movimentações escolhe-se na lista. */
  supply?: Target;
  supplies?: MovementSupplyChoices;
  /** Ajuste de inventário: só administradores. */
  canAdjust: boolean;
  onSuccess: (message: string) => void;
};

export function MovementDialog({ onSuccess, ...props }: Props) {
  return (
    <FormDialog title="Registrar movimentação" trigger={newTrigger("Nova movimentação")} action={saveMovementAction} submitLabel="Registrar" onSuccess={onSuccess}>
      {({ errorField, values }) => <MovementFields key={JSON.stringify(values)} errorField={errorField} values={values} {...props} />}
    </FormDialog>
  );
}

function MovementFields({ supply, supplies, canAdjust, errorField, values }: Omit<Props, "onSuccess"> & { errorField?: string; values?: Record<string, string> }) {
  const [supplyId, setSupplyId] = useState(values?.supplyId ?? String(supply?.id ?? ""));
  const [type, setType] = useState(values?.type ?? "");
  const target = supply ?? supplies?.find((s) => String(s.id) === supplyId);
  const types = MANUAL_TYPES.filter((t) => target?.active !== false || !requiresActiveSupply(t));
  const adjusting = type === "AJUSTE";
  const manual = type && !adjusting ? (type as ManualType) : null;
  const needsReason = adjusting || (manual !== null && requiresReason(manual));
  const balance = target?.stock ? `${target.stock.quantity} ${unitLabel(target.stock.unit, target.stock.quantity)}` : null;
  return (
    <div className="space-y-4">
      {supply ? (
        <input type="hidden" name="supplyId" value={supply.id} />
      ) : (
        <Field label="Suprimento" invalid={errorField === "supplyId"}>
          <select name="supplyId" required value={supplyId} onChange={(e) => setSupplyId(e.target.value)} className={inputClass}>
            <option value="">Escolha…</option>
            {supplies?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.manufacturer.name} (saldo {s.stock?.quantity ?? 0}){s.active ? "" : " · inativo"}
              </option>
            ))}
          </select>
        </Field>
      )}
      {balance && <p className="text-xs text-muted">Saldo atual: {balance}.</p>}
      <Field label="Tipo" invalid={errorField === "type"}>
        <select name="type" required value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          <option value="">Escolha…</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABEL[t]}
            </option>
          ))}
          {canAdjust && <option value="AJUSTE">Ajuste de inventário</option>}
        </select>
      </Field>
      {adjusting ? (
        <Field label="Quantidade contada" invalid={errorField === "counted"}>
          <input name="counted" type="number" min={0} step={1} required defaultValue={values?.counted} className={inputClass} />
        </Field>
      ) : (
        <Field label="Quantidade" invalid={errorField === "quantity"}>
          <input name="quantity" type="number" min={1} step={1} required defaultValue={values?.quantity} className={inputClass} />
        </Field>
      )}
      {manual === "DESCARTE" && (
        <Field label="Motivo do descarte" invalid={errorField === "discardReason"}>
          <select name="discardReason" required defaultValue={values?.discardReason ?? ""} className={inputClass}>
            <option value="">Escolha…</option>
            {DISCARD_REASONS.map((r) => (
              <option key={r} value={r}>
                {DISCARD_REASON_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
      )}
      {manual === "SAIDA_TRANSFERENCIA" && (
        <Field label="Destino" invalid={errorField === "destination"}>
          <input name="destination" required maxLength={200} defaultValue={values?.destination} className={inputClass} />
        </Field>
      )}
      <Field label={needsReason ? "Justificativa" : "Justificativa (opcional)"} invalid={errorField === "reason"}>
        <textarea name="reason" rows={2} required={needsReason} maxLength={5000} defaultValue={values?.reason} className={`${inputClass} resize-y`} />
      </Field>
      <Field label="Observações" invalid={errorField === "notes"}>
        <textarea name="notes" rows={2} maxLength={5000} defaultValue={values?.notes} className={`${inputClass} resize-y`} />
      </Field>
    </div>
  );
}
