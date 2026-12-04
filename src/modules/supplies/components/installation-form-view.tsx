// Página de registro de instalação, montada no servidor.
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { addZonedDays, startOfZonedDay } from "@/lib/time-zone";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { toIsoDate } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { INSTALL_BACKDATE_DAYS } from "../domain/installation";
import { getInstallationChoices } from "../queries/installations";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import { InstallationForm } from "./installation-form";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";

type SearchParams = Record<string, string | string[] | undefined>;

export async function InstallationFormView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const choices = await getInstallationChoices(db);
  const one = (key: string) => (typeof searchParams[key] === "string" ? (searchParams[key] as string) : "");
  const now = new Date();
  const dates = { today: toIsoDate(now), oldest: toIsoDate(addZonedDays(startOfZonedDay(now), -INSTALL_BACKDATE_DAYS)) };
  const initial = { printerId: one("impressora"), replacedId: one("retirar"), ticket: parseTicketNumber(one("pr")) ?? "" };

  return (
    <>
      <Link href="/toners/instalacoes" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" aria-hidden />
        Voltar às instalações
      </Link>
      <InstallationForm key={`${initial.printerId}-${initial.replacedId}-${initial.ticket}`} choices={choices} viewerId={access.viewer.id} dates={dates} initial={initial} />
    </>
  );
}
