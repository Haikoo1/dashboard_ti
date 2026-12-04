// Tipos de movimentação: rótulos e o que cada um exige.
import type { DiscardReason, StockMovementType } from "@/generated/prisma/enums";

export const MOVEMENT_TYPES = [
  "SALDO_INICIAL",
  "ENTRADA_COMPRA",
  "ENTRADA_REPOSICAO",
  "DEVOLUCAO_ESTOQUE",
  "AJUSTE_ENTRADA",
  "ENTRADA_OUTRA",
  "SAIDA_INSTALACAO",
  "SAIDA_TRANSFERENCIA",
  "DEVOLUCAO_FORNECEDOR",
  "AJUSTE_SAIDA",
  "DESCARTE",
  "SAIDA_OUTRA",
  "ESTORNO",
] as const satisfies readonly StockMovementType[];

/** Registráveis pelo formulário. Saldo inicial, instalação, ajuste e estorno têm operação própria. */
export const MANUAL_TYPES = [
  "ENTRADA_COMPRA",
  "ENTRADA_REPOSICAO",
  "DEVOLUCAO_ESTOQUE",
  "ENTRADA_OUTRA",
  "SAIDA_TRANSFERENCIA",
  "DEVOLUCAO_FORNECEDOR",
  "DESCARTE",
  "SAIDA_OUTRA",
] as const satisfies readonly StockMovementType[];
export type ManualType = (typeof MANUAL_TYPES)[number];

export const requiresReason = (type: ManualType) => type !== "ENTRADA_COMPRA" && type !== "ENTRADA_REPOSICAO";

/** Modelo inativo não recebe compra nem reposição. */
export const requiresActiveSupply = (type: ManualType) => type === "ENTRADA_COMPRA" || type === "ENTRADA_REPOSICAO";

/** Estorno não se estorna; o que nasceu de uma instalação só é desfeito anulando a instalação. */
export const canReverse = (m: { type: StockMovementType; installationId: number | null }) => m.type !== "ESTORNO" && m.installationId === null;

export const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  SALDO_INICIAL: "Saldo inicial",
  ENTRADA_COMPRA: "Entrada por compra",
  ENTRADA_REPOSICAO: "Reposição",
  DEVOLUCAO_ESTOQUE: "Devolução ao estoque",
  AJUSTE_ENTRADA: "Ajuste de inventário (entrada)",
  ENTRADA_OUTRA: "Outra entrada",
  SAIDA_INSTALACAO: "Saída por instalação",
  SAIDA_TRANSFERENCIA: "Transferência",
  DEVOLUCAO_FORNECEDOR: "Devolução ao fornecedor",
  AJUSTE_SAIDA: "Ajuste de inventário (saída)",
  DESCARTE: "Descarte",
  SAIDA_OUTRA: "Outra saída",
  ESTORNO: "Estorno",
};

export const DISCARD_REASONS = ["DEFEITO", "DANIFICADO", "VENCIDO", "INCOMPATIVEL", "OUTRO"] as const satisfies readonly DiscardReason[];

export const DISCARD_REASON_LABEL: Record<DiscardReason, string> = {
  DEFEITO: "Defeito",
  DANIFICADO: "Danificado",
  VENCIDO: "Vencido",
  INCOMPATIVEL: "Incompatível",
  OUTRO: "Outro",
};
