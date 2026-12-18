"use server";

// Server Actions das impressoras e do catálogo. O service confere permissão e
// dados; aqui só se lê o formulário e se converte o erro em mensagem.
import { NO_OWNER_MESSAGE } from "@/modules/people/owner";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ui/form-dialog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { PRINTER_STATUS_LABEL, PrinterError } from "./domain/rules";
import { createManufacturer, createPrinterModel, updateManufacturer, updatePrinterModel } from "./service/catalog-service";
import { deleteManufacturer, deletePrinter, deletePrinterModel, deleteSupply } from "./service/exclusion-service";
import { cancelMaintenance, concludeMaintenance, openMaintenance, updateMaintenance } from "./service/maintenance-service";
import { changePrinterStatus, createPrinter, updatePrinter } from "./service/printer-service";

type Values = Record<string, string>;

export async function savePrinterAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let savedId = 0;
  const result = await run(form, async (actorId, v) => {
    const input = {
      name: v.name ?? "",
      modelId: v.modelId,
      sectorId: v.sectorId,
      serialNumber: v.serialNumber,
      assetTag: v.assetTag,
      location: v.location,
      room: v.room,
      ipAddress: v.ipAddress,
      hostname: v.hostname,
      macAddress: v.macAddress,
      connection: v.connection as never,
      port: v.port,
      technicalInfo: v.technicalInfo,
      notes: v.notes,
    };
    const printer = v.id
      ? await updatePrinter(db, actorId, { ...input, id: Number(v.id), reason: v.reason, expectedUpdatedAt: new Date(v.expectedUpdatedAt) })
      : await createPrinter(db, actorId, { ...input, status: (v.status || undefined) as never });
    savedId = printer.id;
    return "Impressora salva.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect(`/impressoras/${savedId}?salvo=1`);
  return result;
}

export async function changePrinterStatusAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const printer = await changePrinterStatus(db, actorId, {
      id: Number(v.id),
      to: v.to as never,
      reason: v.reason,
      expectedUpdatedAt: new Date(v.expectedUpdatedAt),
    });
    return `Status alterado para ${PRINTER_STATUS_LABEL[printer.status]}.`;
  });
}

export async function openMaintenanceAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await openMaintenance(db, actorId, { ...maintenanceFields(v), printerId: Number(v.printerId), changeStatus: v.changeStatus === "on" });
    return "Manutenção aberta.";
  });
}

export async function updateMaintenanceAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await updateMaintenance(db, actorId, { ...maintenanceFields(v), ...maintenanceTarget(v), status: v.status as never, solution: v.solution });
    return "Manutenção atualizada.";
  });
}

export async function concludeMaintenanceAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await concludeMaintenance(db, actorId, {
      ...maintenanceTarget(v), solution: v.solution ?? "", diagnosis: v.diagnosis, notes: v.notes, changeStatus: v.changeStatus === "on",
    });
    return "Manutenção concluída.";
  });
}

export async function cancelMaintenanceAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await cancelMaintenance(db, actorId, { ...maintenanceTarget(v), reason: v.reason ?? "", changeStatus: v.changeStatus === "on" });
    return "Manutenção cancelada.";
  });
}

const maintenanceFields = (v: Values) => ({
  type: v.type as never,
  problem: v.problem ?? "",
  diagnosis: v.diagnosis,
  notes: v.notes,
});
const maintenanceTarget = (v: Values) => ({ id: Number(v.id), expectedUpdatedAt: new Date(v.expectedUpdatedAt) });

export async function deletePrinterAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await run(form, async (actorId, v) => {
    await deletePrinter(db, actorId, Number(v.id));
    return "Impressora excluída.";
  });
  if (result.ok) redirect("/impressoras/lista");
  return result;
}

/** Exclusão pela lista: fica na própria página, sem perder os filtros. */
export async function deletePrinterRowAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await deletePrinter(db, actorId, Number(v.id));
    return "Impressora excluída.";
  });
}

export async function deleteSupplyAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await run(form, async (actorId, v) => {
    await deleteSupply(db, actorId, Number(v.id));
    return "Toner excluído.";
  });
  if (result.ok) redirect("/toners/modelos");
  return result;
}

export async function deleteManufacturerAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await deleteManufacturer(db, actorId, Number(v.id));
    return "Fabricante excluído.";
  });
}

export async function deletePrinterModelAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await deletePrinterModel(db, actorId, Number(v.id));
    return "Modelo excluído.";
  });
}

export async function saveManufacturerAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    if (!v.id) return `Fabricante "${(await createManufacturer(db, actorId, { name: v.name ?? "" })).name}" cadastrado.`;
    const updated = await updateManufacturer(db, actorId, { id: Number(v.id), name: v.name ?? "", active: v.active === "on" });
    return `Fabricante "${updated.name}" atualizado.`;
  });
}

export async function savePrinterModelAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const input = {
      manufacturerId: v.manufacturerId,
      name: v.name ?? "",
      kind: v.kind as never,
      technology: v.technology as never,
      color: v.color as never,
      features: v.features,
    };
    if (!v.id) return `Modelo "${(await createPrinterModel(db, actorId, input)).name}" cadastrado.`;
    const updated = await updatePrinterModel(db, actorId, { ...input, id: Number(v.id), active: v.active === "on" });
    return `Modelo "${updated.name}" atualizado.`;
  });
}

async function run(form: FormData, operation: (actorId: number, values: Values) => Promise<string>): Promise<ActionResult> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Values;
  const actor = await getCurrentUser();
  if (!actor) return { ok: false, message: NO_OWNER_MESSAGE, values };
  try {
    const message = await operation(actor.id, values);
    refresh();
    return { ok: true, message };
  } catch (e) {
    if (e instanceof PrinterError) {
      if (e.code === "CONFLITO") refresh();
      return { ok: false, message: e.message, field: e.field, values };
    }
    console.error(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values };
  }
}
