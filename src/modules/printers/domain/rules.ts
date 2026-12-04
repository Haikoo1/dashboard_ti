// Regras das impressoras: erros, permissões e transições de status.
import type { PrinterStatus, UserRole } from "@/generated/prisma/enums";

export type PrinterErrorCode =
  | "NAO_ENCONTRADO"
  | "USUARIO_INVALIDO"
  | "SEM_PERMISSAO"
  | "DADOS_INVALIDOS"
  | "DUPLICADO"
  | "TRANSICAO_INVALIDA"
  | "CONFLITO"
  | "SEM_ALTERACAO";

export class PrinterError extends Error {
  constructor(
    readonly code: PrinterErrorCode,
    message: string,
    /** Campo do formulário relacionado ao erro, quando houver. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "PrinterError";
  }
}

export const PRINTER_STATUS_LABEL: Record<PrinterStatus, string> = {
  ATIVA: "Ativa",
  INATIVA: "Inativa",
  MANUTENCAO: "Em manutenção",
  INDISPONIVEL: "Indisponível",
};

/** Cadastro, identificação, catálogo, inativação e reativação: só administradores. */
export function canRegisterPrinters(role: UserRole): boolean {
  return role === "ADMIN";
}

/** Status, localização, rede e manutenções: equipe de TI. */
export function canOperatePrinters(role: UserRole): boolean {
  return role === "ADMIN" || role === "TECNICO";
}

const TRANSITIONS: Record<PrinterStatus, readonly PrinterStatus[]> = {
  ATIVA: ["MANUTENCAO", "INDISPONIVEL", "INATIVA"],
  MANUTENCAO: ["ATIVA", "INDISPONIVEL", "INATIVA"],
  INDISPONIVEL: ["ATIVA", "MANUTENCAO", "INATIVA"],
  INATIVA: ["ATIVA"],
};

export function allowedStatusTransitions(from: PrinterStatus): readonly PrinterStatus[] {
  return TRANSITIONS[from];
}

export function requiresStatusReason(from: PrinterStatus, to: PrinterStatus): boolean {
  return from === "ATIVA" || from === "INATIVA" || to === "INATIVA";
}

export function canChangeStatus(role: UserRole, from: PrinterStatus, to: PrinterStatus): boolean {
  return from === "INATIVA" || to === "INATIVA" ? canRegisterPrinters(role) : canOperatePrinters(role);
}

/** Quem pode ser o técnico de uma manutenção. */
export const canBeTechnician = (user: { role: UserRole; active: boolean }) => user.active && canOperatePrinters(user.role);
