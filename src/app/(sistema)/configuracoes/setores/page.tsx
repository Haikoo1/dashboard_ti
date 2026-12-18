import type { Metadata } from "next";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { SectorsPanel } from "@/modules/people/components/sectors-panel";
import { getCurrentUser } from "@/modules/people/current-user";
import { listSectors } from "@/modules/people/queries";
import { SettingsSkeleton } from "../settings-skeleton";

export const metadata: Metadata = { title: "Setores" };

export default function SetoresPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SectorsContent />
    </Suspense>
  );
}

async function SectorsContent() {
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  await getCurrentUser(); // confere a sessão no servidor
  return <SectorsPanel sectors={await listSectors(db)} />;
}
