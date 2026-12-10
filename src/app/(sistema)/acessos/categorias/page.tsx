import { Suspense } from "react";
import { AccessCategoriesView } from "@/modules/access/components/access-categories-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function CategoriasAcessoPage() {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      <AccessCategoriesView />
    </Suspense>
  );
}
