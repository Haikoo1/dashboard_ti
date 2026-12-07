import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { KnowledgeTypes } from "@/modules/knowledge/components/taxonomy-views";

export default function Page() {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      <KnowledgeTypes />
    </Suspense>
  );
}
