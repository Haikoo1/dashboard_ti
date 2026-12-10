// Regras do cofre de acessos: rótulos, quem pode o quê e os erros do módulo.
// Sem login real, o papel vem do usuário escolhido no sistema: é controle de perfil, não proteção
// contra quem altera o cookie (Etapa 12). Por isso o banco REAL também recusa guardar senha
// (ver identity-trust.ts).
import type { AccessEventType, AccessVisibility, UserRole } from "@/generated/prisma/enums";

export const ACCESS_VISIBILITIES = ["EQUIPE_TI", "SOMENTE_ADMIN"] as const satisfies readonly AccessVisibility[];

export const VISIBILITY_LABEL: Record<AccessVisibility, string> = {
  EQUIPE_TI: "Equipe de TI",
  SOMENTE_ADMIN: "Somente administradores",
};

/** Nomes dos campos como a auditoria os guarda (lista fechada, igual ao CHECK do banco). */
export const CHANGE_FIELDS = {
  name: "nome",
  url: "url",
  username: "usuario",
  description: "descricao",
  notes: "observacoes",
  categoryId: "categoria",
  visibility: "visibilidade",
} as const;
export type AccessField = keyof typeof CHANGE_FIELDS;

export type Viewer = { id: number; role: UserRole; active: boolean } | null;

const isAdmin = (v: Viewer): v is NonNullable<Viewer> => v !== null && v.active && v.role === "ADMIN";
const isStaff = (v: Viewer): v is NonNullable<Viewer> => v !== null && v.active && (v.role === "ADMIN" || v.role === "TECNICO");

/** O solicitante não usa o cofre. */
export const canUseVault = isStaff;

/** Leitura: o administrador vê tudo; o técnico vê o que é "Equipe de TI". */
export function canViewAccess(viewer: Viewer, access: { visibility: AccessVisibility }): boolean {
  if (isAdmin(viewer)) return true;
  return isStaff(viewer) && access.visibility === "EQUIPE_TI";
}

/**
 * Cadastrar, editar, arquivar, reativar e trocar ou apagar a senha.
 * DECISÃO EM ABERTO (D2): hoje só o administrador escreve. Se o técnico puder escrever nos
 * acessos "Equipe de TI", a mudança é só aqui (e nos testes).
 * ATENÇÃO: lockWritable (service/shared.ts) chama canWriteAccess(ator, null) ANTES de travar a linha;
 * com o técnico escrevendo, esse "null" passa a significar "pode escrever em algum acesso", e a
 * conferência por acesso (visibilidade) continua valendo depois do lock. Testar os dois passos.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- o acesso entra na assinatura para a decisão D2 (ela depende da visibilidade)
export function canWriteAccess(viewer: Viewer, _access: { visibility: AccessVisibility } | null): boolean {
  return isAdmin(viewer);
}

/** Histórico de auditoria (quem viu, revelou, copiou, alterou, foi negado): somente o administrador. */
export const canViewHistory = isAdmin;

/**
 * Limites por pessoa e por janela, contados pelos próprios eventos de auditoria. Passou do limite:
 * a operação é recusada (LIMITE_EXCEDIDO), nada é revelado e nenhum evento novo é gravado.
 * Frear a raspagem em massa de senhas é o objetivo; uso normal fica longe destes números.
 */
export const REVEAL_LIMIT = { max: 10, windowMs: 60_000 } as const;
export const COPY_LIMIT = { max: 20, windowMs: 60_000 } as const;
/** Abrir o mesmo acesso várias vezes seguidas gera um só evento CONSULTADO nesta janela. */
export const CONSULT_DEDUPE_MS = 30_000;

export const LIST_PAGE_SIZE = 25;
export const HISTORY_PAGE_SIZE = 50;

/** Categorias de acesso: somente o administrador. */
export const canManageAccessCategories = isAdmin;

export type AccessErrorCode =
  | "ACESSO_INEXISTENTE"
  | "NAO_ENCONTRADO"
  | "SEM_PERMISSAO"
  | "DADOS_INVALIDOS"
  | "DUPLICADO"
  | "CONFLITO"
  | "USUARIO_INVALIDO"
  | "COFRE_FECHADO"
  | "LIMITE_EXCEDIDO"
  | "FALHA_COFRE"
  | "FALHA_GRAVACAO";

/** As mensagens nunca carregam senha, cifrado nem texto vindo do banco. */
export class AccessError extends Error {
  constructor(
    readonly code: AccessErrorCode,
    message: string,
    /** Campo do formulário relacionado ao erro, quando houver. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "AccessError";
  }
}

/** Códigos fechados que a auditoria aceita em ACESSO_NEGADO (mesma lista do CHECK do banco). */
export const DENIAL_REASONS = ["SEM_PERMISSAO", "ACESSO_INEXISTENTE", "USUARIO_INVALIDO", "COFRE_FECHADO", "LIMITE_EXCEDIDO", "DADOS_INVALIDOS"] as const;
export type DenialReason = (typeof DENIAL_REASONS)[number];

/** Erros que viram tentativa negada na auditoria. Erro de digitação não entra: só barreira de acesso. */
export const DENIAL_BY_ERROR: Partial<Record<AccessErrorCode, DenialReason>> = {
  SEM_PERMISSAO: "SEM_PERMISSAO",
  ACESSO_INEXISTENTE: "ACESSO_INEXISTENTE",
  USUARIO_INVALIDO: "USUARIO_INVALIDO",
  COFRE_FECHADO: "COFRE_FECHADO",
  LIMITE_EXCEDIDO: "LIMITE_EXCEDIDO",
};

export type { AccessEventType };

/** Nome de cada evento na tela do histórico. */
export const EVENT_LABEL: Record<AccessEventType, string> = {
  CRIADO: "Cadastrado",
  EDITADO: "Editado",
  SENHA_DEFINIDA: "Senha guardada",
  SENHA_ALTERADA: "Senha trocada",
  SENHA_APAGADA: "Senha apagada",
  CONSULTADO: "Aberto",
  SENHA_REVELADA: "Senha revelada",
  SENHA_COPIADA: "Senha copiada",
  ARQUIVADO: "Arquivado",
  REATIVADO: "Reativado",
  ACESSO_NEGADO: "Tentativa negada",
};

/** Campos como a auditoria os guarda (sem acento) e como aparecem na tela. */
export const CHANGE_LABEL: Record<string, string> = {
  nome: "Nome",
  url: "Endereço",
  usuario: "Usuário",
  descricao: "Descrição",
  observacoes: "Observações",
  categoria: "Categoria",
  visibilidade: "Visibilidade",
};

/** Motivo da negação (código fechado da auditoria) em palavras. */
export const DENIAL_LABEL: Record<string, string> = {
  SEM_PERMISSAO: "Sem permissão",
  ACESSO_INEXISTENTE: "Acesso inexistente ou oculto",
  USUARIO_INVALIDO: "Usuário inválido",
  COFRE_FECHADO: "Cofre fechado (banco real sem autenticação)",
  LIMITE_EXCEDIDO: "Limite por minuto excedido",
  DADOS_INVALIDOS: "Dados inválidos",
};
