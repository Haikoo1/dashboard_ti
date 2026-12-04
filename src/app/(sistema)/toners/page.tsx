import { Suspense } from "react";
import { SuppliesOverview, SuppliesOverviewSkeleton } from "@/modules/supplies/components/supplies-overview";

export default function TonersPage({ searchParams }: PageProps<"/toners">) {
  return (
    <Suspense fallback={<SuppliesOverviewSkeleton />}>
      {searchParams.then((params) => (
        <SuppliesOverview searchParams={params} />
      ))}
    </Suspense>
  );
}
