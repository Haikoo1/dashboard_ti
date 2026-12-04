"use client";

// Formulário de cadastro e edição. Técnicos veem a identificação sem poder
// alterá-la (os valores atuais vão junto, e o service confere a permissão).
import { Cpu, MapPin, Network, Printer, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Field, inputClass } from "@/components/ui/form-dialog";
import { savePrinterAction } from "../actions";
import { CONNECTION_LABEL } from "../domain/labels";
import { PRINTER_STATUS_LABEL } from "../domain/rules";
import { PRINTER_CONNECTIONS, PRINTER_STATUSES } from "../domain/schemas";
import type { FormOptions } from "../queries/catalog";

export type PrinterFormValues = Record<string, string>;
type Choice = [value: string | number, label: string];

export function PrinterForm({ initial, options, canRegister }: { initial: PrinterFormValues; options: FormOptions; canRegister: boolean }) {
  const [state, action, pending] = useActionState(savePrinterAction, null);
  const values = state?.values ?? initial;
  const editing = Boolean(initial.id);
  const error = state && !state.ok ? state.field : undefined;
  const locked = !canRegister;

  const text = (name: string, label: string, props: { required?: boolean; maxLength?: number; placeholder?: string; readOnly?: boolean } = {}) => (
    <Field label={props.required ? `${label} *` : label} invalid={error === name}>
      <input name={name} defaultValue={values[name] ?? ""} className={`${inputClass} read-only:opacity-60`} {...props} />
    </Field>
  );
  const area = (name: string, label: string) => (
    <Field label={label} invalid={error === name}>
      <textarea name={name} rows={3} maxLength={5000} defaultValue={values[name] ?? ""} className={`${inputClass} resize-y`} />
    </Field>
  );
  const select = (name: string, label: string, choices: Choice[], empty: string, props: { required?: boolean; disabled?: boolean } = {}) => (
    <Field label={props.required ? `${label} *` : label} invalid={error === name}>
      {/* Campo desabilitado não é enviado: o valor atual vai escondido. */}
      {props.disabled && <input type="hidden" name={name} value={values[name] ?? ""} />}
      <select name={props.disabled ? undefined : name} defaultValue={values[name] ?? ""} className={inputClass} {...props}>
        <option value="">{empty}</option>
        {choices.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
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

      <Section icon={Printer} title="Identificação" hint={locked ? "Somente administradores alteram estes campos." : undefined}>
        {text("name", "Identificação", { required: true, maxLength: 100, placeholder: "Ex.: IMP-FIN-01", readOnly: locked })}
        {select("modelId", "Modelo", options.models.map((m): Choice => [m.id, m.name]), "Escolha o modelo…", { required: true, disabled: locked })}
        {text("serialNumber", "Número de série", { maxLength: 100, readOnly: locked })}
        {text("assetTag", "Patrimônio", { maxLength: 50, readOnly: locked })}
        {!editing && select("status", "Status", PRINTER_STATUSES.map((s): Choice => [s, PRINTER_STATUS_LABEL[s]]), "Ativa (padrão)")}
        {canRegister && (
          <p className="self-end pb-2 text-[11px] text-faint">
            Modelo não está na lista?{" "}
            <Link href="/impressoras/catalogo" className="text-gold hover:underline">
              Cadastre no Catálogo
            </Link>
            .
          </p>
        )}
      </Section>

      <Section icon={MapPin} title="Localização">
        {select("sectorId", "Setor", options.sectors.map((s): Choice => [s.id, s.name]), "Escolha o setor…", { required: true })}
        {select("responsibleId", "Responsável pelo equipamento", options.users.map((u): Choice => [u.id, u.name]), "Não informado")}
        {text("location", "Localização física", { maxLength: 150, placeholder: "Ex.: 2º andar, corredor leste" })}
        {text("room", "Sala ou complemento", { maxLength: 100 })}
      </Section>

      <Section icon={Network} title="Rede">
        {select("connection", "Tipo de conexão", PRINTER_CONNECTIONS.map((c): Choice => [c, CONNECTION_LABEL[c]]), "Não informado")}
        {text("ipAddress", "Endereço IP", { maxLength: 45, placeholder: "Ex.: 192.168.0.50" })}
        {text("hostname", "Hostname", { maxLength: 253 })}
        {text("macAddress", "Endereço MAC", { maxLength: 17, placeholder: "AA:BB:CC:DD:EE:FF" })}
        {text("port", "Protocolo ou porta de impressão", { maxLength: 100, placeholder: "Ex.: IPP, RAW 9100, USB001" })}
      </Section>

      <Section icon={Cpu} title="Informações técnicas e observações">
        {area("technicalInfo", "Informações técnicas")}
        {area("notes", "Observações")}
        {editing && area("reason", "Motivo da alteração (opcional, vai para o histórico)")}
      </Section>

      {state && !state.ok && (
        <p role="alert" className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
          {state.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href={editing ? `/impressoras/${initial.id}` : "/impressoras/lista"} className="rounded-lg px-3.5 py-2 text-xs font-medium text-muted hover:text-text">
          Cancelar
        </Link>
        <button type="submit" disabled={pending} className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright disabled:opacity-50">
          {pending ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar impressora"}
        </button>
      </div>
    </form>
  );
}

function Section({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h3 className="mb-4 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="grid size-7 place-items-center rounded-lg border border-gold-line bg-gold-soft text-gold">
          <Icon className="size-4" aria-hidden />
        </span>
        {title}
        {hint && <span className="text-[11px] font-normal text-faint">{hint}</span>}
      </h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
