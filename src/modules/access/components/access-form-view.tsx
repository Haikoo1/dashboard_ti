// Cadastro e edição de acesso (somente administrador). id ausente = acesso novo.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { AccessError } from "../domain/rules";
import { listAccessCategories } from "../queries/accesses";
import { openAccess } from "../service/view-service";
import { AccessForm, type AccessFormValues } from "./access-form";
import { VaultAccessDenied, VaultBanner, getVaultAccess } from "./access-gate";
import { AccessStatusBadge } from "./badges";

export async function AccessFormView({ id }: { id?: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getVaultAccess();
  if (!access.allowed) return <VaultAccessDenied viewer={access.viewer} />;
  if (!access.canWrite) {
    return <PrintersNotice title={id !== undefined ? "Edição restrita a administradores" : "Cadastro restrito a administradores"} message="Técnicos consultam os acessos; quem cadastra e edita é o administrador." />;
  }

  let initial: AccessFormValues = { visibility: "EQUIPE_TI" };
  let status: "ATIVO" | "ARQUIVADO" | null = null;
  let currentCategoryId: number | null = null;
  if (id !== undefined) {
    const numeric = /^[0-9]{1,10}$/.test(id) ? Number(id) : 0;
    if (numeric === 0) return <PrintersNotice title="Acesso não encontrado" message="Confira o endereço ou volte à lista de acessos." />;
    try {
      // Abrir para editar também conta como consulta (fica no histórico).
      const detail = await openAccess(db, access.viewer.id, { id: numeric });
      status = detail.status;
      currentCategoryId = detail.categoryId;
      initial = {
        id: String(detail.id),
        name: detail.name,
        url: detail.url ?? "",
        username: detail.username ?? "",
        description: detail.description ?? "",
        notes: detail.notes ?? "",
        categoryId: String(detail.categoryId),
        visibility: detail.visibility,
        expectedUpdatedAt: detail.updatedAt.toISOString(),
      };
    } catch (e) {
      if (e instanceof AccessError && (e.code === "ACESSO_INEXISTENTE" || e.code === "DADOS_INVALIDOS")) {
        return <PrintersNotice title="Acesso não encontrado" message="Confira o endereço ou volte à lista de acessos." />;
      }
      return <PrintersNotice title="Não foi possível abrir o acesso" message={e instanceof AccessError ? e.message : "Tente novamente em instantes."} />;
    }
  }

  // Categorias inativas não são oferecidas em cadastros novos; a atual do acesso continua aparecendo.
  const all = await listAccessCategories(db, access.viewer.id);
  const categories = all.filter((c) => c.active || c.id === currentCategoryId).map((c) => ({ id: c.id, name: c.name, active: c.active }));

  return (
    <div className="space-y-4">
      <VaultBanner policy={access.policy} />
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-base font-semibold">{id !== undefined ? "Editar acesso" : "Novo acesso"}</h3>
        {status && <AccessStatusBadge status={status} />}
      </div>
      {categories.length === 0 && (
        <p role="alert" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Cadastre uma categoria antes de criar acessos (aba Categorias).
        </p>
      )}
      {id !== undefined && (
        <p className="text-xs text-faint">A senha não é editada aqui: guarde, troque ou apague na tela do acesso, onde cada mudança fica registrada.</p>
      )}
      <AccessForm
        key={initial.expectedUpdatedAt ?? "novo"}
        initial={initial}
        categories={categories}
        askSecret={id === undefined && access.policy.allowed}
        cancelHref={id !== undefined ? `/acessos/${id}` : "/acessos"}
      />
    </div>
  );
}
