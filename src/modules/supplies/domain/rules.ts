// Regras dos suprimentos: erros, permissões e sentido das movimentações.
import type { StockMovementType, SupplyType, TonerColor, UserRole } from "@/generated/prisma/enums";

export type SupplyErrorCode =
  | "NAO_ENCONTRADO"
  | "USUARIO_INVALIDO"
  | "SEM_PERMISSAO"
  | "DADOS_INVALIDOS"
  | "DUPLICADO"
  | "CONFLITO"
  | "ESTOQUE_INSUFICIENTE";

export class SupplyError extends Error {
  constructor(
    readonly code: SupplyErrorCode,
    message: string,
    /** Campo do formulário relacionado ao erro, quando houver. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "SupplyError";
  }
}

/** Consulta ao módulo: equipe de TI. */
export const canViewSupplies = (role: UserRole) => role === "ADMIN" || role === "TECNICO";

/** Movimentações do dia a dia: equipe de TI. Ajuste e estorno são do administrador. */
export const canOperateSupplies = canViewSupplies;

/** Cadastro, compatibilidade, mínimo, ajuste e estorno: só administradores. */
export const canRegisterSupplies = (role: UserRole) => role === "ADMIN";

/** Tipos em que a cor identifica o item (o banco também exige). */
export const requiresColor = (type: SupplyType) => type === "TONER" || type === "CARTUCHO_TINTA";

/** Suprimento colorido ligado a impressora monocromática: aviso, não bloqueio. */
export const colorMismatch = (color: TonerColor | null, printerIsColor: boolean | null) =>
  printerIsColor === false && (color === "CIANO" || color === "MAGENTA" || color === "AMARELO" || color === "TRICOLOR");

/** O estorno não entra aqui: seu sentido é o inverso do da movimentação estornada. */
export type DirectedMovementType = Exclude<StockMovementType, "ESTORNO">;

const DIRECTION: Record<DirectedMovementType, 1 | -1> = {
  SALDO_INICIAL: 1,
  ENTRADA_COMPRA: 1,
  ENTRADA_REPOSICAO: 1,
  DEVOLUCAO_ESTOQUE: 1,
  AJUSTE_ENTRADA: 1,
  ENTRADA_OUTRA: 1,
  SAIDA_INSTALACAO: -1,
  SAIDA_TRANSFERENCIA: -1,
  DEVOLUCAO_FORNECEDOR: -1,
  AJUSTE_SAIDA: -1,
  DESCARTE: -1,
  SAIDA_OUTRA: -1,
};

export const movementDirection = (type: DirectedMovementType) => DIRECTION[type];

/** Teto por movimentação e por saldo: evita erro de digitação e estouro do inteiro. */
export const MAX_STOCK = 1_000_000;
