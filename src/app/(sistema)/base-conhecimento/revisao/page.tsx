import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { ReviewView } from "@/modules/knowledge/components/review-view";

export default function RevisaoPage({ searchParams }: PageProps<"/base-conhecimento/revisao">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {searchParams.then((query) => (
        <ReviewView sent={query.enviada === "1"} decided={query.decidida === "1"} />
      ))}
    </Suspense>
  );
}
