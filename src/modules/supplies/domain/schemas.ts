// Validação do cadastro de suprimentos e da compatibilidade.
// Campo opcional vazio é gravado como nulo.
import { z } from "zod";
import { REMOVAL_DESTINATIONS, REMOVAL_REASONS } from "./installation";
import { DISCARD_REASONS, MANUAL_TYPES, requiresReason, type ManualType } from "./movements";
import { MAX_STOCK } from "./rules";
import { PRINT_TECHNOLOGIES, TONER_COLORS, optional, optionalText, requiredId, type FormInput } from "@/modules/printers/domain/schemas";

export const SUPPLY_TYPES = ["TONER", "CARTUCHO_TINTA", "CILINDRO", "UNIDADE_IMAGEM", "KIT_MANUTENCAO", "OUTRO"] as const;
export const SUPPLY_ORIGINS = ["ORIGINAL", "COMPATIVEL"] as const;

export const supplySchema = z.object({
  manufacturerId: requiredId("Escolha o fabricante."),
  /** Omitido: o código serve de nome. */
  name: optional(z.string().trim().min(2, "Informe o nome (ao menos 2 caracteres).").max(100, "Use no máximo 100 caracteres.")),
  code: z.string({ error: "Informe o código." }).trim().toUpperCase().min(1, "Informe o código.").max(60, "Use no máximo 60 caracteres."),
  /** Omitido: toner no cadastro; na edição, mantém o tipo. */
  type: optional(z.enum(SUPPLY_TYPES, { error: "Escolha o tipo." })),
  color: optional(z.enum(TONER_COLORS, { error: "Escolha a cor." })),
  technology: optional(z.enum(PRINT_TECHNOLOGIES, { error: "Tecnologia inválida." })),
  origin: optional(z.enum(SUPPLY_ORIGINS, { error: "Escolha entre original e compatível." })),
  capacity: optionalText(100),
  description: optionalText(200),
  notes: optionalText(5000),
  yieldPages: optional(
    z.coerce.number({ error: "Informe o rendimento em páginas (número inteiro)." }).int("Informe um número inteiro de páginas.").positive("O rendimento deve ser maior que zero.").max(10_000_000, "Rendimento alto demais."),
  ),
});
export type SupplyInput = FormInput<z.input<typeof supplySchema>, "manufacturerId" | "code">;

const wholeNumber = (message: string, min: number) =>
  z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v)) : v), z.number({ error: message }).int(message).min(min, message).max(MAX_STOCK, "Quantidade alta demais."));

export const stockConfigSchema = z.object({
  supplyId: requiredId("Escolha o suprimento."),
  minimum: wholeNumber("Informe o estoque mínimo (número inteiro, zero ou mais).", 0),
  /** Vazia: "unidade". */
  unit: z.string().trim().max(30, "Use no máximo 30 caracteres.").transform((v) => v || "unidade"),
  location: optionalText(150).transform((v) => v ?? null),
});
export type StockConfigInput = { supplyId: number | string; minimum: number | string; unit: string; location: string };

export const initialBalanceSchema = z.object({
  supplyId: requiredId("Escolha o suprimento."),
  quantity: wholeNumber("Informe uma quantidade inteira maior que zero.", 1),
  notes: optionalText(5000),
});
export type InitialBalanceInput = { supplyId: number | string; quantity: number | string; notes?: string };

export const movementSchema = z
  .object({
    supplyId: requiredId("Escolha o suprimento."),
    type: z.enum(MANUAL_TYPES, { error: "Escolha o tipo de movimentação." }),
    quantity: wholeNumber("Informe uma quantidade inteira maior que zero.", 1),
    reason: optionalText(5000),
    discardReason: optional(z.enum(DISCARD_REASONS, { error: "Escolha o motivo do descarte." })),
    destination: optionalText(200),
    notes: optionalText(5000),
  })
  .superRefine((v, ctx) => {
    const require = (missing: boolean, path: string, message: string) => missing && ctx.addIssue({ code: "custom", path: [path], message });
    require(v.type === "DESCARTE" && !v.discardReason, "discardReason", "Escolha o motivo do descarte.");
    require(v.type === "SAIDA_TRANSFERENCIA" && !v.destination, "destination", "Informe o destino da transferência.");
    require(requiresReason(v.type) && !v.reason, "reason", "Informe a justificativa.");
  })
  // Campo que não pertence ao tipo escolhido não é gravado.
  .transform((v) => ({
    ...v,
    discardReason: v.type === "DESCARTE" ? v.discardReason : undefined,
    destination: v.type === "SAIDA_TRANSFERENCIA" ? v.destination : undefined,
  }));
export type MovementFormInput = { supplyId: number | string; type: ManualType; quantity: number | string; reason?: string; discardReason?: string; destination?: string; notes?: string };

const requiredReason = z.string({ error: "Informe a justificativa." }).trim().min(1, "Informe a justificativa.").max(5000, "Use no máximo 5000 caracteres.");

export const adjustmentSchema = z.object({
  supplyId: requiredId("Escolha o suprimento."),
  /** Quantidade contada na prateleira; a diferença é calculada na gravação. */
  counted: wholeNumber("Informe a quantidade contada (zero ou mais).", 0),
  reason: requiredReason,
  notes: optionalText(5000),
});
export type AdjustmentInput = { supplyId: number | string; counted: number | string; reason: string; notes?: string };

export const reversalSchema = z.object({ movementId: requiredId("Movimentação inválida."), reason: requiredReason });
export type ReversalInput = { movementId: number | string; reason: string };

export const installationSchema = z
  .object({
    printerId: requiredId("Escolha a impressora."),
    supplyId: requiredId("Escolha o suprimento."),
    quantity: wholeNumber("Informe uma quantidade inteira maior que zero.", 1),
    /** AAAA-MM-DD; vazia: hoje. */
    installedOn: optional(z.string()),
    technicianId: optional(z.coerce.number().int().positive()),
    notes: optionalText(5000),
    /** Número do PR atendido (PR-AAAA-NNNN). */
    ticket: optionalText(20),
    /** Instalação em uso que está sendo substituída. */
    replacedId: optional(z.coerce.number().int().positive()),
    removalReason: optional(z.enum(REMOVAL_REASONS, { error: "Escolha o motivo da retirada." })),
    removalDestination: optional(z.enum(REMOVAL_DESTINATIONS, { error: "Escolha o destino do item retirado." })),
    removalNotes: optionalText(5000),
  })
  .superRefine((v, ctx) => {
    if (!v.replacedId) return;
    const require = (missing: boolean, path: string, message: string) => missing && ctx.addIssue({ code: "custom", path: [path], message });
    require(!v.removalReason, "removalReason", "Escolha o motivo da retirada.");
    require(!v.removalDestination, "removalDestination", "Escolha o destino do item retirado.");
    require(v.removalDestination === "DEVOLVIDO_ESTOQUE" && v.removalReason === "ESGOTADO", "removalDestination", "Item esgotado não volta ao estoque.");
    require(v.removalDestination === "DEVOLVIDO_ESTOQUE" && !v.removalNotes, "removalNotes", "Justifique a devolução ao estoque.");
  });
export type InstallationInput = {
  printerId: number | string;
  supplyId: number | string;
  quantity: number | string;
  installedOn?: string;
  technicianId?: number | string;
  notes?: string;
  ticket?: string;
  replacedId?: number | string;
  removalReason?: string;
  removalDestination?: string;
  removalNotes?: string;
};

export const voidSchema = z.object({ installationId: requiredId("Instalação inválida."), reason: requiredReason });
export type VoidInput = { installationId: number | string; reason: string };

export const compatibilityNotesSchema = optionalText(300);
export const compatibilitySchema = z.object({
  printerModelId: requiredId("Escolha o modelo de impressora."),
  tonerModelId: requiredId("Escolha o suprimento."),
  notes: compatibilityNotesSchema,
});
export type CompatibilityInput = FormInput<z.input<typeof compatibilitySchema>, "printerModelId" | "tonerModelId">;
