import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { NotificationsView } from "@/modules/notifications/components/notifications-view";

export const metadata = { title: "Notificações" };

export default function NotificacoesPage({ searchParams }: PageProps<"/notificacoes">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {searchParams.then((params) => (
        <NotificationsView searchParams={params} />
      ))}
    </Suspense>
  );
}
