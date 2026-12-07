import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { ArticleFormView } from "@/modules/knowledge/components/article-form-view";

export default function NovoArtigoPage({ searchParams }: PageProps<"/base-conhecimento/novo">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {searchParams.then((query) => (
        <ArticleFormView fromPr={typeof query.pr === "string" ? query.pr : undefined} />
      ))}
    </Suspense>
  );
}
