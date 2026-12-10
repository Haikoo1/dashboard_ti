// O que vira notificação, calculado dos fatos já gravados. Função pura: não lê nem grava nada.
import type { NotificationKind } from "@/generated/prisma/enums";
import { stockSituation } from "@/modules/supplies/domain/stock";
import { APP_TIME_ZONE } from "@/lib/time-zone";

/** Manutenção aberta há mais tempo que isto está parada. */
export const STALLED_MAINTENANCE_DAYS = 7;

export type Facts = {
  /** PRs ainda abertos com o prazo vencido. */
  overdueTickets: { id: number; number: string; title: string; dueAt: Date }[];
  /** Suprimentos ativos, com o saldo atual. */
  supplies: { id: number; label: string; quantity: number; minimum: number }[];
  /** Manutenções ainda abertas há mais de STALLED_MAINTENANCE_DAYS. */
  stalledMaintenances: { id: number; printerId: number; printerName: string; openedAt: Date }[];
};

export type PendingNotification = {
  kind: NotificationKind;
  /** Identifica o motivo: só existe uma notificação em aberto por chave. */
  key: string;
  title: string;
  detail: string;
  href: string;
};

const date = new Intl.DateTimeFormat("pt-BR", { timeZone: APP_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function buildNotifications(facts: Facts): PendingNotification[] {
  const make = (kind: NotificationKind, id: number, title: string, detail: string, href: string) => ({
    kind,
    key: `${kind}:${id}`,
    title: cut(title, 200),
    detail: cut(detail, 300),
    href,
  });

  // Os textos não dizem "há X dias": mudariam a cada dia sem nada ter mudado.
  const tickets = facts.overdueTickets.map((t) =>
    make("PR_ATRASADO", t.id, `${t.number} está atrasado`, `${t.title} · prazo venceu em ${date.format(t.dueAt)}`, `/prs/${t.number}`),
  );

  const supplies = facts.supplies.flatMap((s) => {
    const situation = stockSituation({ ...s, active: true });
    const href = `/toners/modelos/${s.id}`;
    if (situation === "SEM_ESTOQUE") {
      return [make("TONER_SEM_ESTOQUE", s.id, `${s.label} sem estoque`, s.minimum > 0 ? `Saldo zerado, mínimo ${s.minimum}` : "Saldo zerado", href)];
    }
    if (situation === "BAIXO") return [make("TONER_BAIXO", s.id, `${s.label} abaixo do mínimo`, `Saldo ${s.quantity}, mínimo ${s.minimum}`, href)];
    return [];
  });

  const maintenances = facts.stalledMaintenances.map((m) =>
    make("MANUTENCAO_PARADA", m.id, `Manutenção parada: ${m.printerName}`, `Aberta desde ${date.format(m.openedAt)}`, `/impressoras/${m.printerId}`),
  );

  return [...tickets, ...supplies, ...maintenances];
}
