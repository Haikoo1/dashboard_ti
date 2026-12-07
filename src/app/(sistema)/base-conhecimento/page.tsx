import { Suspense } from "react";
import { KnowledgeHome, KnowledgeHomeSkeleton } from "@/modules/knowledge/components/knowledge-home";

export default function BaseConhecimentoPage() {
  return (
    <Suspense fallback={<KnowledgeHomeSkeleton />}>
      <KnowledgeHome />
    </Suspense>
  );
}
