// Validação dos dados de impressoras, fabricantes e modelos.
// Campo opcional vazio é gravado como nulo.
import { z } from "zod";

export const PRINTER_KINDS = ["IMPRESSORA", "MULTIFUNCIONAL", "ETIQUETAS", "PLOTTER", "OUTRO"] as const;
export const PRINT_TECHNOLOGIES = ["LASER", "LED", "JATO_DE_TINTA", "TERMICA", "MATRICIAL", "OUTRA"] as const;
export const PRINTER_CONNECTIONS = ["REDE", "USB", "OUTRA"] as const;
export const PRINTER_STATUSES = ["ATIVA", "INATIVA", "MANUTENCAO", "INDISPONIVEL"] as const;

/** Entrada dos formulários: só os campos de R são obrigatórios. */
type FormInput<T, R extends keyof T> = Pick<T, R> & Partial<Omit<T, R>>;

const emptyToNull = (v: unknown) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v);
const optional = <S extends z.ZodType>(schema: S) => z.preprocess(emptyToNull, schema.nullable());

const requiredId = (message: string) => z.coerce.number({ error: message }).int(message).positive(message);
const requiredText = (label: string, min: number, max: number) =>
  z
    .string({ error: `Informe ${label}.` })
    .trim()
    .min(min, `Informe ${label} (ao menos ${min} caracteres).`)
    .max(max, `Use no máximo ${max} caracteres.`);
const optionalText = (max: number) => optional(z.string().trim().max(max, `Use no máximo ${max} caracteres.`));
/** Identificadores comparados sem diferenciar maiúsculas. */
const optionalCode = (max: number) => optional(z.string().trim().toUpperCase().max(max, `Use no máximo ${max} caracteres.`));

/** Aceita AA:BB:CC:DD:EE:FF, com hífens, no formato aabb.ccdd.eeff ou sem separador. */
export function normalizeMac(value: string): string | null {
  const v = value.trim();
  const valid =
    /^[0-9a-f]{2}([:-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/i.test(v) || /^(?:[0-9a-f]{4}\.){2}[0-9a-f]{4}$/i.test(v) || /^[0-9a-f]{12}$/i.test(v);
  if (!valid) return null;
  return v.replace(/[^0-9a-f]/gi, "").toUpperCase().match(/../g)!.join(":");
}

const macAddress = z.string().transform((v, ctx) => {
  const mac = normalizeMac(v);
  if (mac) return mac;
  ctx.addIssue({ code: "custom", message: "Endereço MAC inválido (ex.: AA:BB:CC:DD:EE:FF)." });
  return z.NEVER;
});

const ipAddress = z.string().trim().toLowerCase().pipe(z.union([z.ipv4(), z.ipv6()], { error: "Endereço IP inválido." }));

const HOST_LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .max(253, "Hostname longo demais.")
  .regex(new RegExp(`^${HOST_LABEL}(?:\\.${HOST_LABEL})*$`), "Hostname inválido: use letras, números, hífen e ponto.");

export const printerSchema = z.object({
  name: requiredText("a identificação", 2, 100),
  modelId: requiredId("Escolha o modelo."),
  sectorId: requiredId("Escolha o setor."),
  serialNumber: optionalCode(100),
  assetTag: optionalCode(50),
  location: optionalText(150),
  room: optionalText(100),
  responsibleId: optional(z.coerce.number().int().positive()),
  ipAddress: optional(ipAddress),
  hostname: optional(hostname),
  macAddress: optional(macAddress),
  connection: optional(z.enum(PRINTER_CONNECTIONS)),
  port: optionalText(100),
  technicalInfo: optionalText(5000),
  notes: optionalText(5000),
});
export type PrinterInput = FormInput<z.input<typeof printerSchema>, "name" | "modelId" | "sectorId">;
export type PrinterData = z.output<typeof printerSchema>;

export const initialStatusSchema = z.enum(PRINTER_STATUSES, { error: "Escolha o status." }).default("ATIVA");

export const reasonSchema = optionalText(5000);

export const MAINTENANCE_TYPES = ["PREVENTIVA", "CORRETIVA", "LIMPEZA", "TROCA_DE_PECAS", "CONFIGURACAO", "CONEXAO", "IMPRESSAO", "OUTRO"] as const;

const maintenanceFields = {
  type: z.enum(MAINTENANCE_TYPES, { error: "Escolha o tipo de manutenção." }),
  problem: requiredText("a descrição do problema", 5, 5000),
  technicianId: requiredId("Escolha o técnico."),
  diagnosis: optionalText(5000),
  notes: optionalText(5000),
};

export const openMaintenanceSchema = z.object({ printerId: requiredId("Impressora inválida."), ...maintenanceFields });
export const updateMaintenanceSchema = z.object({
  id: requiredId("Manutenção inválida."),
  status: z.enum(["ABERTA", "EM_ANDAMENTO"], { error: "Situação inválida." }),
  solution: optionalText(5000),
  ...maintenanceFields,
});
export const concludeMaintenanceSchema = z.object({
  id: requiredId("Manutenção inválida."),
  solution: requiredText("a solução aplicada", 2, 5000),
  diagnosis: optionalText(5000),
  notes: optionalText(5000),
});
export const cancelMaintenanceSchema = z.object({
  id: requiredId("Manutenção inválida."),
  reason: requiredText("o motivo do cancelamento", 2, 5000),
});

export const manufacturerSchema = z.object({ name: requiredText("o nome do fabricante", 2, 100) });
export type ManufacturerInput = z.input<typeof manufacturerSchema>;

export const printerModelSchema = z.object({
  manufacturerId: requiredId("Escolha o fabricante."),
  name: requiredText("o nome do modelo", 1, 100),
  kind: optional(z.enum(PRINTER_KINDS)),
  technology: optional(z.enum(PRINT_TECHNOLOGIES)),
  color: optional(z.enum(["sim", "nao"]).transform((v) => v === "sim")),
  features: optionalText(5000),
});
export type PrinterModelInput = FormInput<z.input<typeof printerModelSchema>, "manufacturerId" | "name">;

export const TONER_COLORS = ["PRETO", "CIANO", "MAGENTA", "AMARELO", "TRICOLOR", "OUTRA"] as const;

export const tonerModelSchema = z.object({
  manufacturerId: requiredId("Escolha o fabricante."),
  code: z.string({ error: "Informe o código do toner." }).trim().toUpperCase().min(1, "Informe o código do toner.").max(60, "Use no máximo 60 caracteres."),
  color: z.enum(TONER_COLORS, { error: "Escolha a cor." }),
  description: optionalText(200),
  yieldPages: optional(
    z.coerce.number({ error: "Informe o rendimento em páginas (número inteiro)." }).int("Informe um número inteiro de páginas.").positive("O rendimento deve ser maior que zero.").max(10_000_000, "Rendimento alto demais."),
  ),
});
export type TonerModelInput = FormInput<z.input<typeof tonerModelSchema>, "manufacturerId" | "code" | "color">;

export const compatibilityNotesSchema = optionalText(300);
export const compatibilitySchema = z.object({
  printerModelId: requiredId("Escolha o modelo de impressora."),
  tonerModelId: requiredId("Escolha o toner."),
  notes: compatibilityNotesSchema,
});
export type CompatibilityInput = FormInput<z.input<typeof compatibilitySchema>, "printerModelId" | "tonerModelId">;
