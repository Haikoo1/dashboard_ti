import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { SuggestionView } from "@/modules/knowledge/components/suggestion-view";

export default function SugestaoPage({ params }: PageProps<"/base-conhecimento/revisao/sugestoes/[id]">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {params.then(({ id }) => (
        <SuggestionView id={Number(id)} />
      ))}
    </Suspense>
  );
}
