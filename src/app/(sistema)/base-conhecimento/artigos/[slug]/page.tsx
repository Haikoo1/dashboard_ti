import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { ArticleDetailView } from "@/modules/knowledge/components/article-detail-view";

export default function ArtigoPage({ params }: PageProps<"/base-conhecimento/artigos/[slug]">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {params.then(({ slug }) => (
        <ArticleDetailView slug={slug} />
      ))}
    </Suspense>
  );
}
