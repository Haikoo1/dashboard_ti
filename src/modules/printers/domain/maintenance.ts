// Regras das manutenções de impressoras.
import type { MaintenanceStatus, MaintenanceType, PrinterStatus } from "@/generated/prisma/enums";

export const MAINTENANCE_TYPE_LABEL: Record<MaintenanceType, string> = {
  PREVENTIVA: "Preventiva",
  CORRETIVA: "Corretiva",
  LIMPEZA: "Limpeza",
  TROCA_DE_PECAS: "Troca de peças",
  CONFIGURACAO: "Configuração",
  CONEXAO: "Problemas de conexão",
  IMPRESSAO: "Problemas de impressão",
  OUTRO: "Outros",
};

export const MAINTENANCE_STATUS_LABEL: Record<MaintenanceStatus, string> = {
  ABERTA: "Aberta",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const isOpenMaintenance = (status: MaintenanceStatus) => status === "ABERTA" || status === "EM_ANDAMENTO";

/** Status sugerido para a impressora ao abrir uma manutenção (nunca automático). */
export function statusAfterOpening(printer: PrinterStatus): "MANUTENCAO" | null {
  return printer === "ATIVA" || printer === "INDISPONIVEL" ? "MANUTENCAO" : null;
}

/** Ao concluir ou cancelar: voltar para ativa, se não restar outra manutenção aberta. */
export function statusAfterClosing(printer: PrinterStatus, otherOpen: number): "ATIVA" | null {
  return printer === "MANUTENCAO" && otherOpen === 0 ? "ATIVA" : null;
}
