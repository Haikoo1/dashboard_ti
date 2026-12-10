import { Suspense } from "react";
import { AccessDetailView } from "@/modules/access/components/access-detail-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function AcessoPage({ params, searchParams }: PageProps<"/acessos/[id]">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {Promise.all([params, searchParams]).then(([{ id }, query]) => (
        <AccessDetailView id={id} saved={query.salvo === "1"} />
      ))}
    </Suspense>
  );
}
