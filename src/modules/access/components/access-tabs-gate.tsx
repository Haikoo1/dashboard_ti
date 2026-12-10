// Descobre, no servidor, se a pessoa atual pode ver o histórico para montar as abas.
import { connection } from "next/server";
import { getCurrentUser } from "@/modules/people/current-user";
import { canViewHistory, type Viewer } from "../domain/rules";
import { AccessTabs } from "./access-tabs";

export async function AccessTabsGate() {
  await connection();
  const viewer = await getCurrentUser();
  return <AccessTabs showHistory={canViewHistory(viewer as Viewer)} />;
}
