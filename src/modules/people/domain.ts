// Regras do cadastro de setores e nomes dos papéis (que o histórico ainda mostra).
import { z } from "zod";
import type { UserRole } from "@/generated/prisma/enums";

export const ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: "Administrador",
  TECNICO: "Técnico",
  SOLICITANTE: "Solicitante",
};

export type PeopleErrorCode = "NAO_ENCONTRADO" | "SEM_PERMISSAO" | "DADOS_INVALIDOS" | "DUPLICADO";

export class PeopleError extends Error {
  constructor(
    readonly code: PeopleErrorCode,
    message: string,
    /** Campo do formulário relacionado ao erro, quando houver. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "PeopleError";
  }
}

export const sectorSchema = z.object({
  name: z
    .string({ error: "Informe o nome do setor." })
    .trim()
    .min(2, "O nome do setor deve ter ao menos 2 caracteres.")
    .max(100, "O nome do setor pode ter no máximo 100 caracteres."),
});
export type SectorInput = z.input<typeof sectorSchema>;

