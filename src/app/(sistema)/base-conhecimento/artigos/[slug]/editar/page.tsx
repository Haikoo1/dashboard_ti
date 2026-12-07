import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { ArticleFormView } from "@/modules/knowledge/components/article-form-view";

export default function EditarArtigoPage({ params, searchParams }: PageProps<"/base-conhecimento/artigos/[slug]/editar">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={6} />}>
      {Promise.all([params, searchParams]).then(([{ slug }, query]) => (
        <ArticleFormView slug={slug} saved={query.salvo === "1"} />
      ))}
    </Suspense>
  );
}
