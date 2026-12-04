"use client";

// Registro de instalação ou troca. Só oferece o que é compatível com a impressora escolhida.
import Link from "next/link";
import { useActionState, useState } from "react";
import { Field, inputClass, keepFieldsOnError } from "@/components/ui/form-dialog";
import { formatDate } from "@/modules/dashboard/domain/format";
import { tonerColorLabel } from "@/modules/printers/domain/labels";
import { saveInstallationAction } from "../actions";
import { REMOVAL_DESTINATIONS, REMOVAL_DESTINATION_LABEL, REMOVAL_REASONS, REMOVAL_REASON_LABEL } from "../domain/installation";
import { SUPPLY_TYPE_LABEL } from "../domain/labels";
import type { InstallationChoices } from "../queries/installations";

type Props = {
  choices: InstallationChoices;
  viewerId: number;
  dates: { today: string; oldest: string };
  initial: { printerId: string; replacedId: string; ticket: string };
};

type Item = { type: string; color: string | null };
const sameKind = (a: Item, b: Item) => a.type === b.type && a.color === b.color;

export function InstallationForm({ choices, viewerId, dates, initial }: Props) {
  const [state, action, pending] = useActionState(saveInstallationAction, null);
  const [printerId, setPrinterId] = useState(initial.printerId);
  const [supplyId, setSupplyId] = useState("");
  const [replacedId, setReplacedId] = useState(initial.replacedId);
  const [destination, setDestination] = useState("");
  const error = state && !state.ok ? state.field : undefined;

  const printer = choices.printers.find((p) => String(p.id) === printerId);
  const supplies = choices.compatibilities.filter((c) => c.printerModelId === printer?.modelId).map((c) => c.tonerModel);
  const installed = printer?.supplyInstallations ?? [];
  const replaced = installed.find((i) => String(i.id) === replacedId);

  function chooseSupply(value: string) {
    setSupplyId(value);
    const supply = supplies.find((s) => String(s.id) === value);
    if (!supply || (replaced && sameKind(replaced.supply, supply))) return;
    // Sugere retirar o item do mesmo tipo e cor que está na impressora.
    const match = installed.find((i) => sameKind(i.supply, supply));
    if (match) setReplacedId(String(match.id));
  }

  return (
    <form action={action} onReset={keepFieldsOnError(state)} className="space-y-5">
      <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
        <h3 className="mb-4 text-sm font-semibold">Instalação</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Impressora *" invalid={error === "printerId"}>
            <select
              name="printerId"
              required
              value={printer ? printerId : ""}
              onChange={(e) => {
                setPrinterId(e.target.value);
                setSupplyId("");
                setReplacedId("");
              }}
              className={inputClass}
            >
              <option value="">Escolha…</option>
              {choices.printers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.sector.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Suprimento *" invalid={error === "supplyId"}>
            <select name="supplyId" required value={supplyId} onChange={(e) => chooseSupply(e.target.value)} disabled={!printer} className={inputClass}>
              <option value="">{printer && supplies.length === 0 ? "Nenhum suprimento compatível" : "Escolha…"}</option>
              {supplies.map((s) => (
                <option key={s.id} value={s.id} disabled={!s.stock?.quantity}>
                  {s.name} · {s.manufacturer.name} {s.code}
                  {s.color ? ` · ${tonerColorLabel(s.color)}` : ""} (saldo {s.stock?.quantity ?? 0})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quantidade *" invalid={error === "quantity"}>
            <input name="quantity" type="number" min={1} step={1} required defaultValue={1} className={inputClass} />
          </Field>
          <Field label="Data da instalação *" invalid={error === "installedOn"}>
            <input name="installedOn" type="date" required defaultValue={dates.today} min={dates.oldest} max={dates.today} className={inputClass} />
          </Field>
          <Field label="PR atendido (opcional)" invalid={error === "ticket"}>
            <input name="ticket" list="prs-da-impressora" maxLength={20} placeholder="PR-AAAA-NNNN" defaultValue={initial.ticket} className={inputClass} />
            <datalist id="prs-da-impressora">
              {printer?.tickets.map((t) => (
                <option key={t.number} value={t.number}>
                  {t.title}
                </option>
              ))}
            </datalist>
          </Field>
          <Field label="Responsável" invalid={error === "technicianId"}>
            <select name="technicianId" defaultValue={viewerId} className={inputClass}>
              {choices.technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observações" invalid={error === "notes"}>
              <textarea name="notes" rows={2} maxLength={5000} className={`${inputClass} resize-y`} />
            </Field>
          </div>
        </div>
      </section>

      {installed.length > 0 && (
        <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
          <h3 className="mb-4 text-sm font-semibold">Substituição</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Item retirado da impressora" invalid={error === "replacedId"}>
                <select name="replacedId" value={replaced ? replacedId : ""} onChange={(e) => setReplacedId(e.target.value)} className={inputClass}>
                  <option value="">Nenhum (não é uma troca)</option>
                  {installed.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.supply.name} · {SUPPLY_TYPE_LABEL[i.supply.type]}
                      {i.supply.color ? ` ${tonerColorLabel(i.supply.color)}` : ""} · qtd. {i.quantity} · instalado em {formatDate(new Date(i.installedAt))}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {replaced && (
              <>
                <Field label="Motivo da retirada *" invalid={error === "removalReason"}>
                  <select name="removalReason" required defaultValue="" className={inputClass}>
                    <option value="">Escolha…</option>
                    {REMOVAL_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {REMOVAL_REASON_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Destino do item retirado *" invalid={error === "removalDestination"}>
                  <select name="removalDestination" required value={destination} onChange={(e) => setDestination(e.target.value)} className={inputClass}>
                    <option value="">Escolha…</option>
                    {REMOVAL_DESTINATIONS.map((d) => (
                      <option key={d} value={d}>
                        {REMOVAL_DESTINATION_LABEL[d]}
                      </option>
                    ))}
                  </select>
                </Field>
                {destination === "DEVOLVIDO_ESTOQUE" && (
                  <p className="text-[11px] text-warning sm:col-span-2">Só volta ao estoque unidade inteira e aproveitável. Quantidade somada ao saldo: {replaced.quantity}.</p>
                )}
                <div className="sm:col-span-2">
                  <Field label={destination === "DEVOLVIDO_ESTOQUE" ? "Justificativa da devolução *" : "Observações da retirada"} invalid={error === "removalNotes"}>
                    <textarea name="removalNotes" rows={2} required={destination === "DEVOLVIDO_ESTOQUE"} maxLength={5000} className={`${inputClass} resize-y`} />
                  </Field>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href={initial.ticket ? `/prs/${initial.ticket}` : initial.printerId ? `/impressoras/${initial.printerId}?aba=suprimentos` : "/toners/instalacoes"} className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:text-text">
          Cancelar
        </Link>
        <button type="submit" disabled={pending} className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          {pending ? "Registrando…" : replaced ? "Registrar troca" : "Registrar instalação"}
        </button>
      </div>
    </form>
  );
}
