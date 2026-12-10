import { KeyRound, Lock } from "lucide-react";
import type { AccessStatus, AccessVisibility } from "@/generated/prisma/enums";
import { cn } from "@/lib/cn";
import { VISIBILITY_LABEL } from "../domain/rules";

const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium";

export function AccessStatusBadge({ status }: { status: AccessStatus }) {
  return (
    <span className={cn(chip, status === "ATIVO" ? "border-success/40 bg-success/10 text-success" : "border-border text-faint")}>
      {status === "ATIVO" ? "Ativo" : "Arquivado"}
    </span>
  );
}

export function VisibilityBadge({ visibility }: { visibility: AccessVisibility }) {
  return (
    <span className={cn(chip, visibility === "SOMENTE_ADMIN" ? "border-gold-line bg-gold-soft text-gold" : "border-border-strong text-muted")}>
      {visibility === "SOMENTE_ADMIN" && <Lock className="size-3" aria-hidden />}
      {VISIBILITY_LABEL[visibility]}
    </span>
  );
}

export function SecretBadge({ hasSecret }: { hasSecret: boolean }) {
  return (
    <span className={cn(chip, hasSecret ? "border-info/40 bg-info/10 text-info" : "border-border text-faint")}>
      <KeyRound className="size-3" aria-hidden />
      {hasSecret ? "Senha guardada" : "Sem senha"}
    </span>
  );
}
