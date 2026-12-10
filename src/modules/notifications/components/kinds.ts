// Como cada tipo de aviso aparece na tela (lista e preferências).
import { Clock, Droplet, Wrench, type LucideIcon } from "lucide-react";
import type { NotificationKind } from "@/generated/prisma/client";
import { STALLED_MAINTENANCE_DAYS } from "../domain";

export const KIND: Record<NotificationKind, { icon: LucideIcon; tone: string; label: string; when: string }> = {
  PR_ATRASADO: { icon: Clock, tone: "text-danger", label: "PR atrasado", when: "Um PR em aberto passa do prazo." },
  TONER_SEM_ESTOQUE: { icon: Droplet, tone: "text-danger", label: "Toner sem estoque", when: "O saldo de um toner ativo chega a zero." },
  TONER_BAIXO: { icon: Droplet, tone: "text-warning", label: "Toner baixo", when: "O saldo de um toner ativo fica abaixo do mínimo." },
  MANUTENCAO_PARADA: {
    icon: Wrench,
    tone: "text-warning",
    label: "Manutenção parada",
    when: `Uma manutenção fica aberta há mais de ${STALLED_MAINTENANCE_DAYS} dias.`,
  },
};
