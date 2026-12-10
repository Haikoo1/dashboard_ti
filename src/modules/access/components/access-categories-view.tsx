import { canManageAccessCategories } from "../domain/rules";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { listAccessCategories } from "../queries/accesses";
import { AccessCategoriesPanel } from "./access-categories";
import { VaultAccessDenied, getVaultAccess } from "./access-gate";

export async function AccessCategoriesView() {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getVaultAccess();
  if (!access.allowed) return <VaultAccessDenied viewer={access.viewer} />;
  const categories = await listAccessCategories(db, access.viewer.id);
  return <AccessCategoriesPanel items={categories} canEdit={canManageAccessCategories(access.viewer)} />;
}
