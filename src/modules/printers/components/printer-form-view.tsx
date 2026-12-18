// Monta, no servidor, os dados dos formulários de cadastro e edição.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { canRegisterPrinters } from "../domain/rules";
import { getFormOptions } from "../queries/catalog";
import { PrinterForm, type PrinterFormValues } from "./printer-form";
import { PrintersAccessDenied, PrintersNotice, getPrintersAccess } from "./printers-access";

/** id ausente = cadastro novo. */
export async function PrinterFormView({ id }: { id?: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getPrintersAccess();
  if (!access.allowed) return <PrintersAccessDenied viewer={access.viewer} />;
  const canRegister = canRegisterPrinters(access.viewer.role);

  const printer = id !== undefined && /^\d{1,9}$/.test(id) ? await db.printer.findUnique({ where: { id: Number(id), excludedAt: null } }) : null;
  if (id !== undefined && !printer) return <PrintersNotice title="Impressora não encontrada" message="Confira o endereço ou volte à lista de equipamentos." />;
  if (!printer && !canRegister) return <PrintersNotice title="Cadastro restrito" message="Somente administradores cadastram impressoras." />;

  const options = await getFormOptions(db, printer ?? undefined);
  if (!printer && (options.models.length === 0 || options.sectors.length === 0)) {
    return <PrintersNotice title="Falta um cadastro antes" message="É preciso ter ao menos um modelo (aba Catálogo) e um setor ativo (Configurações)." />;
  }

  const initial: PrinterFormValues = printer
    ? {
        ...Object.fromEntries(Object.entries(printer).map(([k, v]) => [k, v === null ? "" : String(v)])),
        expectedUpdatedAt: printer.updatedAt.toISOString(),
      }
    : {};

  return (
    <>
      <h3 className="text-base font-semibold">{printer ? `Editar ${printer.name}` : "Nova impressora"}</h3>
      <PrinterForm key={initial.expectedUpdatedAt ?? "nova"} initial={initial} options={options} canRegister={canRegister} />
    </>
  );
}
