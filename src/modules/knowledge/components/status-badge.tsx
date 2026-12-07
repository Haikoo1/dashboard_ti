import type { KbArticleStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { STATUS_LABEL } from "../domain/rules";

const TONE: Record<KbArticleStatus, string> = {
  RASCUNHO: "border-border-strong text-muted",
  EM_REVISAO: "border-warning/40 bg-warning/10 text-warning",
  PUBLICADO: "border-success/40 bg-success/10 text-success",
  ARQUIVADO: "border-border text-faint",
};

export function ArticleStatusBadge({ status }: { status: KbArticleStatus }) {
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[status])}>{STATUS_LABEL[status]}</span>;
}
