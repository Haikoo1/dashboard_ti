// Situação do estoque, calculada a partir do cadastro e do saldo (não é gravada).

export type StockSituation = "DISPONIVEL" | "BAIXO" | "SEM_ESTOQUE" | "INATIVO";

export const STOCK_SITUATION_LABEL: Record<StockSituation, string> = {
  DISPONIVEL: "Disponível",
  BAIXO: "Estoque baixo",
  SEM_ESTOQUE: "Sem estoque",
  INATIVO: "Inativo",
};

/** Só a unidade padrão ganha plural; a digitada pelo usuário aparece como está. */
export const unitLabel = (unit: string, quantity: number) => (unit === "unidade" && quantity !== 1 ? "unidades" : unit);

export function stockSituation({ active, quantity, minimum }: { active: boolean; quantity: number; minimum: number }): StockSituation {
  if (!active) return "INATIVO";
  if (quantity === 0) return "SEM_ESTOQUE";
  return quantity <= minimum ? "BAIXO" : "DISPONIVEL";
}
