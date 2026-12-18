// Página de uma impressora, montada no servidor.
import { ArrowLeft, CircleCheck, Cpu, MapPin, Network, Pencil, Printer, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { CONNECTION_LABEL, KIND_LABEL, TECHNOLOGY_LABEL, colorLabel } from "../domain/labels";
import { allowedStatusTransitions, canChangeStatus, canRegisterPrinters } from "../domain/rules";
import { parseHistoryFilter } from "../domain/timeline";
import { getPrinterSupplies, getTonerChoices } from "../queries/catalog";
import { getPrinterDetail, parsePrinterId, type PrinterDetail } from "../queries/detail";
import { getPrinterHistory } from "../queries/history";
import { listMaintenances } from "../queries/maintenance";
import { getPrinterTickets } from "../queries/tickets";
import { PrinterKnowledge } from "@/modules/knowledge/components/equipment-knowledge";
import { deletePrinterAction } from "../actions";
import { DeleteDialog } from "./delete-dialog";
import { PrinterHistory } from "./printer-history";
import { PrinterSupplies } from "./printer-supplies";
import { PrinterInstallations } from "@/modules/supplies/components/printer-installations";
import { canRegisterSupplies } from "@/modules/supplies/domain/rules";
import { getPrinterInstallations } from "@/modules/supplies/queries/installations";
import { getPrinterConsumption } from "@/modules/supplies/queries/overview";
import { PrinterTickets } from "./printer-tickets";
import { PrinterMaintenances } from "./printer-maintenances";
import { PrinterStatusControl } from "./printer-status-control";
import { PrinterStatusBadge } from "./printer-status-badge";
import { PrintersAccessDenied, PrintersNotice, getPrintersAccess } from "./printers-access";

type SearchParams = Record<string, string | string[] | undefined>;

/** Novas seções entram aqui conforme forem liberadas. */
const TABS = [
  ["resumo", "Resumo"],
  ["suprimentos", "Suprimentos"],
  ["chamados", "Chamados"],
  ["manutencoes", "Manutenções"],
  ["historico", "Histórico"],
] as const;

export async function PrinterDetailView({ id: raw, searchParams }: { id: string; searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getPrintersAccess();
  if (!access.allowed) return <PrintersAccessDenied viewer={access.viewer} />;

  const id = parsePrinterId(raw);
  const printer = id === null ? null : await getPrinterDetail(db, id);
  if (!printer) return <PrintersNotice title="Impressora não encontrada" message="Confira o endereço ou volte à lista de equipamentos." />;

  const tab = TABS.find(([key]) => key === searchParams.aba)?.[0] ?? "resumo";
  const filter = parseHistoryFilter(searchParams.tipo);
  const history = tab === "historico" ? await getPrinterHistory(db, printer.id, filter) : [];
  const excluded = printer.excludedAt !== null;
  const canRegister = !excluded && canRegisterPrinters(access.viewer.role);
  const supplies = tab === "suprimentos" ? await getPrinterSupplies(db, printer.modelId) : [];
  const tonerChoices = tab === "suprimentos" && canRegister ? await getTonerChoices(db) : [];
  const installations = tab === "suprimentos" ? await getPrinterInstallations(db, printer.id) : [];
  const consumption = tab === "suprimentos" ? await getPrinterConsumption(db, printer.id, new Date()) : [];
  const tickets = tab === "chamados" ? await getPrinterTickets(db, printer.id) : [];
  const maintenances = tab === "manutencoes" ? await listMaintenances(db, printer.id) : [];
  const choices = allowedStatusTransitions(printer.status).filter((to) => canChangeStatus(access.viewer.role, printer.status, to));

  return (
    <>
      <Link href="/impressoras/lista" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" aria-hidden />
        Voltar à lista
      </Link>

      {excluded && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Impressora excluída. Só consulta do histórico.
        </p>
      )}
      {searchParams.salvo === "1" && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Impressora salva.
        </p>
      )}
      {printer.duplicates.length > 0 && printer.status !== "INATIVA" && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Atenção: {printer.duplicates.map((d) => `o ${d.what} também está em "${d.name}"`).join("; ")}. Confira se é intencional.
        </p>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-gold-line bg-gold-soft text-gold">
            <Printer className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2.5 text-base font-semibold">
              {printer.name}
              <PrinterStatusBadge status={printer.status} />
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {printer.model.manufacturer.name} {printer.model.name}
            </p>
          </div>
        </div>
        {!excluded && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link href={`/impressoras/${printer.id}/editar`} className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-text hover:border-gold-line">
              <Pencil className="size-3.5" aria-hidden />
              Editar
            </Link>
            <PrinterStatusControl id={printer.id} status={printer.status} updatedAt={printer.updatedAt.toISOString()} choices={choices} />
            {canRegister && <DeleteDialog id={printer.id} name={printer.name} action={deletePrinterAction} labelled />}
          </div>
        )}
      </header>

      <nav aria-label="Seções da impressora" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            href={key === "resumo" ? `/impressoras/${printer.id}` : `/impressoras/${printer.id}?aba=${key}`}
            scroll={false}
            aria-current={tab === key ? "page" : undefined}
            className={cn("-mb-px shrink-0 border-b-2 px-3.5 py-2 text-xs font-medium", tab === key ? "border-gold text-text" : "border-transparent text-muted hover:text-text")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "resumo" && (
        <>
          <Sections printer={printer} />
          <PrinterKnowledge viewer={access.viewer} printer={printer} />
        </>
      )}
      {tab === "suprimentos" && (
        <>
          <PrinterInstallations printer={printer} items={installations} consumption={consumption} canVoid={canRegisterSupplies(access.viewer.role)} saved={searchParams.instalado === "1"} />
          <PrinterSupplies model={printer.model} supplies={supplies} choices={tonerChoices} canEdit={canRegister} />
        </>
      )}
      {tab === "chamados" && <PrinterTickets printer={printer} tickets={tickets} />}
      {tab === "manutencoes" && <PrinterMaintenances printer={printer} maintenances={maintenances} />}
      {tab === "historico" && <PrinterHistory printerId={printer.id} filter={filter} items={history} />}

      <p className="text-[11px] text-faint">
        Cadastrada em {formatDateTime(printer.createdAt)}
        {printer.registeredBy ? ` por ${printer.registeredBy}` : ""} · Última atualização em {formatDateTime(printer.updatedAt)}
      </p>
    </>
  );
}

function Sections({ printer: p }: { printer: PrinterDetail }) {
  const inactive = (name: string, active: boolean) => (active ? name : `${name} (inativo)`);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card icon={Printer} title="Identificação">
        <Info label="Identificação">{p.name}</Info>
        <Info label="Fabricante">{p.model.manufacturer.name}</Info>
        <Info label="Modelo">{p.model.name}</Info>
        <Info label="Tipo">{p.model.kind && KIND_LABEL[p.model.kind]}</Info>
        <Info label="Tecnologia">{p.model.technology && TECHNOLOGY_LABEL[p.model.technology]}</Info>
        <Info label="Cor">{p.model.color === null ? null : colorLabel(p.model.color)}</Info>
        <Info label="Número de série" mono>
          {p.serialNumber}
        </Info>
        <Info label="Patrimônio" mono>
          {p.assetTag}
        </Info>
        <Info label="Capacidade e características do modelo" wide>
          {p.model.features}
        </Info>
      </Card>
      <div className="space-y-4">
        <Card icon={MapPin} title="Localização">
          <Info label="Setor">{inactive(p.sector.name, p.sector.active)}</Info>
          <Info label="Localização física">{p.location}</Info>
          <Info label="Sala ou complemento">{p.room}</Info>
        </Card>
        <Card icon={Network} title="Rede">
          <Info label="Tipo de conexão">{p.connection && CONNECTION_LABEL[p.connection]}</Info>
          <Info label="Endereço IP" mono>
            {p.ipAddress}
          </Info>
          <Info label="Hostname" mono>
            {p.hostname}
          </Info>
          <Info label="Endereço MAC" mono>
            {p.macAddress}
          </Info>
          <Info label="Protocolo ou porta">{p.port}</Info>
        </Card>
      </div>
      <div className="lg:col-span-2">
        <Card icon={Cpu} title="Informações técnicas e observações">
          <Info label="Informações técnicas" wide>
            {p.technicalInfo}
          </Info>
          <Info label="Observações" wide>
            {p.notes}
          </Info>
        </Card>
      </div>
    </div>
  );
}

function Card({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-gold" aria-hidden />
        {title}
      </h4>
      <dl className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">{children}</dl>
    </section>
  );
}

function Info({ label, children, mono = false, wide = false }: { label: string; children: ReactNode; mono?: boolean; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className={cn("mt-0.5 text-sm break-words whitespace-pre-line", mono && "font-mono", children ? "text-text" : "text-faint")}>{children || "Não informado"}</dd>
    </div>
  );
}
