import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { canRegisterPrinters } from "../domain/rules";
import { getCatalog } from "../queries/catalog";
import { CatalogPanels } from "./catalog-panels";
import { PrintersAccessDenied, getPrintersAccess } from "./printers-access";

export async function CatalogView() {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getPrintersAccess();
  if (!access.allowed) return <PrintersAccessDenied viewer={access.viewer} />;
  return <CatalogPanels catalog={await getCatalog(db)} canEdit={canRegisterPrinters(access.viewer.role)} />;
}
