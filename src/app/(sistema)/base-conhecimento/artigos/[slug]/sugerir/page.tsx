import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { SuggestView } from "@/modules/knowledge/components/suggest-view";

export default function SugerirPage({ params }: PageProps<"/base-conhecimento/artigos/[slug]/sugerir">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {params.then(({ slug }) => (
        <SuggestView slug={slug} />
      ))}
    </Suspense>
  );
}
