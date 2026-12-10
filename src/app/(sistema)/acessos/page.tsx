import { Suspense } from "react";
import { AccessListView } from "@/modules/access/components/access-list-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function AcessosPage({ searchParams }: PageProps<"/acessos">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {searchParams.then((params) => (
        <AccessListView searchParams={params} />
      ))}
    </Suspense>
  );
}
