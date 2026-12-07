// Categorias, tipos e tags (servidor): categorias são consulta para todos; tipos e tags são do administrador.
import { connection } from "next/server";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canManageTaxonomy } from "../domain/rules";
import { listCategoriesAdmin, listTagsAdmin, listTypesAdmin } from "../queries/form";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { CategoriesPanel, TagsPanel, TypesPanel } from "./taxonomy-panels";

async function guard(adminOnly: boolean, render: (canEdit: boolean) => Promise<ReactNode>): Promise<ReactNode> {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const canEdit = canManageTaxonomy(access.viewer);
  if (adminOnly && !canEdit) return <PrintersNotice title="Área restrita a administradores" message="Somente administradores gerenciam tipos de conteúdo e tags." />;
  return render(canEdit);
}

export const KnowledgeCategories = () => guard(false, async (canEdit) => <CategoriesPanel items={await listCategoriesAdmin(db)} canEdit={canEdit} />);
export const KnowledgeTypes = () => guard(true, async (canEdit) => <TypesPanel items={await listTypesAdmin(db)} canEdit={canEdit} />);
export const KnowledgeTags = () => guard(true, async (canEdit) => <TagsPanel items={await listTagsAdmin(db)} canEdit={canEdit} />);
