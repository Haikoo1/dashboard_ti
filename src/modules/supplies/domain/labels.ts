import type { SupplyEventType, SupplyOrigin, SupplyType } from "@/generated/prisma/enums";

export const SUPPLY_TYPE_LABEL: Record<SupplyType, string> = {
  TONER: "Toner",
  CARTUCHO_TINTA: "Cartucho de tinta",
  CILINDRO: "Cilindro",
  UNIDADE_IMAGEM: "Unidade de imagem",
  KIT_MANUTENCAO: "Kit de manutenção",
  OUTRO: "Outro",
};

export const SUPPLY_ORIGIN_LABEL: Record<SupplyOrigin, string> = { ORIGINAL: "Original", COMPATIVEL: "Compatível" };

export const SUPPLY_EVENT_LABEL: Record<SupplyEventType, string> = {
  CADASTRO: "Cadastro",
  DADOS_ALTERADOS: "Dados alterados",
  ESTOQUE_CONFIGURADO: "Estoque configurado",
  ATIVADO: "Reativado",
  DESATIVADO: "Desativado",
};
