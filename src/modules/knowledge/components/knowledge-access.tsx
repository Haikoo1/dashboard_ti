// Acesso à Base de Conhecimento: qualquer usuário ativo consulta; o que vê depende do papel.
// Sem login, é controle de perfil e não proteção real (limitação documentada no README).
import type { User } from "@/generated/prisma/client";
import { getCurrentUser } from "@/modules/people/current-user";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { articleScope, canUseKnowledge, type ArticleScope } from "../domain/rules";

export type KnowledgeAccess = { allowed: true; viewer: User; scope: ArticleScope } | { allowed: false; viewer: User | null };

export async function getKnowledgeAccess(): Promise<KnowledgeAccess> {
  const viewer = await getCurrentUser();
  const scope = articleScope(viewer);
  return viewer && canUseKnowledge(viewer) && scope ? { allowed: true, viewer, scope } : { allowed: false, viewer };
}

export function KnowledgeAccessDenied({ viewer }: { viewer: User | null }) {
  return viewer ? (
    <PrintersNotice title="Usuário inativo" message="Este usuário está inativo e não pode consultar a Base de Conhecimento." />
  ) : (
    <PrintersNotice
      restricted={false}
      title="Escolha quem está usando o sistema"
      message="A Base de Conhecimento mostra os artigos disponíveis para o seu perfil. Escolha o usuário atual no canto superior direito."
    />
  );
}
