"use client";

// Estoque na página do suprimento. O saldo não é editável: só muda por movimentação.
import { Boxes } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { Notice } from "@/modules/people/components/panel-parts";
import { saveInitialBalanceAction, saveStockConfigAction } from "../actions";
import { stockSituation, unitLabel } from "../domain/stock";
import type { SupplyDetail } from "../queries/catalog";
import { MovementDialog } from "./movement-dialog";
import { SituationBadge } from "./situation-badge";

const secondary = "rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-text hover:border-gold-line";

export function StockPanel({ supply, canEdit }: { supply: SupplyDetail; canEdit: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const stock = supply.stock!;
  const stored: Record<string, string> = { minimum: String(stock.minimum), unit: stock.unit, location: stock.location ?? "", expectedUpdatedAt: stock.updatedAt.toISOString() };
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      {notice && <Notice message={notice} onClose={() => setNotice(null)} />}
      <div className="p-4 sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Boxes className="size-4 text-gold" aria-hidden />
            Estoque
            <SituationBadge situation={stockSituation({ active: supply.active, quantity: stock.quantity, minimum: stock.minimum })} />
          </h4>
          <div className="flex flex-wrap gap-2">
            <MovementDialog supply={supply} canAdjust={canEdit} onSuccess={setNotice} />
            {canEdit && (
              <>
              <FormDialog title="Configurar estoque" trigger={{ className: secondary, content: "Configurar estoque" }} action={saveStockConfigAction} submitLabel="Salvar alterações" onSuccess={setNotice}>
                {({ errorField, values }) => {
                  const v = values ?? stored;
                  return (
                    <div key={JSON.stringify(v)} className="space-y-4">
                      <input type="hidden" name="supplyId" value={supply.id} />
                      <input type="hidden" name="expectedUpdatedAt" value={stored.expectedUpdatedAt} />
                      <Field label="Estoque mínimo" invalid={errorField === "minimum"}>
                        <input name="minimum" type="number" min={0} step={1} required defaultValue={v.minimum} className={inputClass} />
                      </Field>
                      <Field label="Unidade de contagem" invalid={errorField === "unit"}>
                        <input name="unit" maxLength={30} placeholder="unidade" defaultValue={v.unit} className={inputClass} />
                      </Field>
                      <Field label="Local de armazenamento" invalid={errorField === "location"}>
                        <input name="location" maxLength={150} defaultValue={v.location} className={inputClass} />
                      </Field>
                    </div>
                  );
                }}
              </FormDialog>
              {supply._count.movements === 0 && (
                <FormDialog title="Registrar saldo inicial" trigger={{ className: secondary, content: "Saldo inicial" }} action={saveInitialBalanceAction} submitLabel="Registrar" onSuccess={setNotice}>
                  {({ errorField, values }) => (
                    <div key={JSON.stringify(values)} className="space-y-4">
                      <input type="hidden" name="supplyId" value={supply.id} />
                      <p className="text-xs text-muted">Quantidade que já existe no estoque hoje. Só pode ser registrada uma vez e fica no histórico; depois, o saldo muda apenas por movimentações.</p>
                      <Field label={`Quantidade (${stock.unit})`} invalid={errorField === "quantity"}>
                        <input name="quantity" type="number" min={1} step={1} required autoFocus defaultValue={values?.quantity} className={inputClass} />
                      </Field>
                      <Field label="Observações" invalid={errorField === "notes"}>
                        <textarea name="notes" rows={3} maxLength={5000} defaultValue={values?.notes} className={`${inputClass} resize-y`} />
                      </Field>
                    </div>
                  )}
                </FormDialog>
              )}
              </>
            )}
          </div>
        </header>
        <dl className="mt-4 grid gap-x-4 gap-y-3.5 sm:grid-cols-4">
          <Item label="Saldo">
            <span className="text-lg font-semibold">{stock.quantity.toLocaleString("pt-BR")}</span> <span className="text-xs text-muted">{unitLabel(stock.unit, stock.quantity)}</span>
          </Item>
          <Item label="Estoque mínimo">{stock.minimum.toLocaleString("pt-BR")}</Item>
          <Item label="Local de armazenamento">{stock.location ?? <span className="text-faint">Não informado</span>}</Item>
          <Item label="Última movimentação">{stock.lastMovementAt ? formatDateTime(stock.lastMovementAt) : <span className="text-faint">Nenhuma</span>}</Item>
        </dl>
      </div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-sm break-words text-text">{children}</dd>
    </div>
  );
}
