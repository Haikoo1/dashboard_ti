import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { ArticlesView } from "@/modules/knowledge/components/articles-view";

export default function ArtigosPage({ searchParams }: PageProps<"/base-conhecimento/artigos">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {searchParams.then((params) => (
        <ArticlesView searchParams={params} />
      ))}
    </Suspense>
  );
}
