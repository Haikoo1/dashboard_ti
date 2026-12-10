import { Suspense } from "react";
import { AccessFormView } from "@/modules/access/components/access-form-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function NovoAcessoPage() {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      <AccessFormView />
    </Suspense>
  );
}
