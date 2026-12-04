"use server";

// Server Actions dos suprimentos. O service confere permissão e dados;
// aqui só se lê o formulário e se converte o erro em mensagem.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ui/form-dialog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import { SupplyError, colorMismatch } from "./domain/rules";
import { addTonerCompatibility, updateTonerCompatibility } from "./service/compatibility-service";
import { installSupply, voidInstallation } from "./service/installation-service";
import { adjustStock, registerMovement, reverseMovement } from "./service/movement-service";
import { configureStock, registerInitialBalance } from "./service/stock-service";
import { createSupply, updateSupply } from "./service/supply-service";

type Values = Record<string, string>;

export async function saveSupplyAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let savedId = 0;
  const result = await run(form, async (actorId, v) => {
    const input = {
      manufacturerId: v.manufacturerId,
      name: v.name ?? "",
      code: v.code ?? "",
      type: v.type as never,
      color: v.color as never,
      technology: v.technology as never,
      origin: v.origin as never,
      capacity: v.capacity,
      description: v.description,
      notes: v.notes,
      yieldPages: v.yieldPages,
    };
    const supply = v.id
      ? await updateSupply(db, actorId, { ...input, id: Number(v.id), active: v.active === "on", expectedUpdatedAt: new Date(v.expectedUpdatedAt) })
      : await createSupply(db, actorId, input);
    savedId = supply.id;
    return "Suprimento salvo.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect(`/toners/modelos/${savedId}?salvo=1`);
  return result;
}

export async function saveCompatibilityAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    if (v.id) {
      const updated = await updateTonerCompatibility(db, actorId, { id: Number(v.id), notes: v.notes ?? "", active: v.active === "on" });
      return updated.active ? "Compatibilidade atualizada." : "Compatibilidade desfeita (o registro foi mantido).";
    }
    const link = await addTonerCompatibility(db, actorId, { printerModelId: v.printerModelId, tonerModelId: v.tonerModelId, notes: v.notes });
    const [supply, model] = await Promise.all([
      db.tonerModel.findUniqueOrThrow({ where: { id: link.tonerModelId } }),
      db.printerModel.findUniqueOrThrow({ where: { id: link.printerModelId } }),
    ]);
    return colorMismatch(supply.color, model.color)
      ? "Compatibilidade registrada. Atenção: o suprimento é colorido e o modelo de impressora é monocromático."
      : "Compatibilidade registrada.";
  });
}

export async function saveStockConfigAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await configureStock(db, actorId, { supplyId: v.supplyId, minimum: v.minimum ?? "", unit: v.unit ?? "", location: v.location ?? "", expectedUpdatedAt: new Date(v.expectedUpdatedAt) });
    return "Estoque configurado.";
  });
}

export async function saveInitialBalanceAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await registerInitialBalance(db, actorId, { supplyId: v.supplyId, quantity: v.quantity ?? "", notes: v.notes });
    return "Saldo inicial registrado.";
  });
}

export async function saveMovementAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    if (v.type === "AJUSTE") {
      await adjustStock(db, actorId, { supplyId: v.supplyId, counted: v.counted ?? "", reason: v.reason ?? "", notes: v.notes });
      return "Ajuste de inventário registrado.";
    }
    await registerMovement(db, actorId, {
      supplyId: v.supplyId,
      type: v.type as never,
      quantity: v.quantity ?? "",
      reason: v.reason,
      discardReason: v.discardReason,
      destination: v.destination,
      notes: v.notes,
    });
    return "Movimentação registrada.";
  });
}

export async function reverseMovementAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await reverseMovement(db, actorId, { movementId: v.movementId, reason: v.reason ?? "" });
    return "Estorno registrado.";
  });
}

export async function saveInstallationAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let back = "";
  const result = await run(form, async (actorId, v) => {
    const installation = await installSupply(db, actorId, {
      printerId: v.printerId,
      supplyId: v.supplyId,
      quantity: v.quantity ?? "",
      installedOn: v.installedOn,
      technicianId: v.technicianId,
      notes: v.notes,
      ticket: v.ticket,
      replacedId: v.replacedId,
      removalReason: v.removalReason,
      removalDestination: v.removalDestination,
      removalNotes: v.removalNotes,
    });
    // Quem veio de um PR volta para ele.
    const ticket = parseTicketNumber(v.ticket ?? "");
    back = ticket ? `/prs/${ticket}` : `/impressoras/${installation.printerId}?aba=suprimentos&instalado=1`;
    return "Instalação registrada.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect(back);
  return result;
}

export async function voidInstallationAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await voidInstallation(db, actorId, { installationId: v.installationId, reason: v.reason ?? "" });
    return "Instalação anulada.";
  });
}

async function run(form: FormData, operation: (actorId: number, values: Values) => Promise<string>): Promise<ActionResult> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Values;
  const actor = await getCurrentUser();
  if (!actor) return { ok: false, message: "Escolha quem está usando o sistema no canto superior direito.", values };
  try {
    const message = await operation(actor.id, values);
    refresh();
    return { ok: true, message };
  } catch (e) {
    if (e instanceof SupplyError) {
      if (e.code === "CONFLITO") refresh();
      return { ok: false, message: e.message, field: e.field, values };
    }
    console.error(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values };
  }
}
