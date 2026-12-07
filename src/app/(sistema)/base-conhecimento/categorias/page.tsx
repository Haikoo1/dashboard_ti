import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { KnowledgeCategories } from "@/modules/knowledge/components/taxonomy-views";

export default function CategoriasPage() {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      <KnowledgeCategories />
    </Suspense>
  );
}
