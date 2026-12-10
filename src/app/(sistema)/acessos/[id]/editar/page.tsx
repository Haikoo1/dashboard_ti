import { Suspense } from "react";
import { AccessFormView } from "@/modules/access/components/access-form-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function EditarAcessoPage({ params }: PageProps<"/acessos/[id]/editar">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {params.then(({ id }) => (
        <AccessFormView id={id} />
      ))}
    </Suspense>
  );
}
