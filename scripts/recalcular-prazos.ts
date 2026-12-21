// npm run prazos:recalcular            -> só mostra o que mudaria (não grava nada)
// npm run prazos:recalcular -- --aplicar -> grava
//
// Refaz os prazos dos PRs EM ATENDIMENTO (aberto, em andamento, pendente) pela regra de expediente
// (seg–sex, 7h–15h, sem feriados nacionais), repetindo o histórico: abertura + SLA da prioridade
// inicial e cada mudança de prioridade, na ordem em que aconteceram. Os prazos gravados nos eventos
// de mudança de prioridade são refeitos junto, para o histórico continuar batendo com o PR.
// O prazo de resposta só muda se ainda não houve resposta. Nenhum prazo encurta: se o novo ficar
// antes do gravado, o PR é listado e não é tocado. PRs concluídos e cancelados não são tocados.
// Banco: DATABASE_URL.
import "dotenv/config";
import { createPrismaClient } from "../src/lib/db";
import { deadlinesAtOpening, deadlinesOnPriorityChange, type Deadlines } from "../src/modules/tickets/domain/sla";
import { ACTIVE_STATUSES } from "../src/modules/tickets/status";

const apply = process.argv.includes("--aplicar");

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Cuiaba", dateStyle: "short", timeStyle: "short" }).format(d);
const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const target = new URL(url);
  console.log(`Banco: ${target.hostname}${target.pathname}  ·  ${apply ? "GRAVANDO" : "só simulação"}`);
  const db = createPrismaClient(url);
  try {
    const priorities = new Map((await db.priority.findMany()).map((p) => [p.id, p]));
    const tickets = await db.ticket.findMany({
      where: { status: { in: [...ACTIVE_STATUSES] } },
      include: { events: { where: { type: "PRIORIDADE_ALTERADA" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
      orderBy: { id: "asc" },
    });

    let changed = 0;
    const skipped: string[] = [];
    for (const t of tickets) {
      const responded = t.firstResponseAt !== null;
      const first = t.events[0];
      const initial = priorities.get(first?.fromPriorityId ?? t.priorityId);
      if (!initial) throw new Error(`${t.number}: prioridade inicial não encontrada.`);

      // Repete o histórico de prazos. Quem já teve resposta mantém o prazo de resposta como está.
      let state: Deadlines = deadlinesAtOpening(t.openedAt, initial);
      if (responded) state = { ...state, responseDueAt: t.responseDueAt };
      let currentPriority = initial;
      const eventUpdates: { id: number; data: { fromDueAt: Date; toDueAt: Date; fromResponseDueAt?: Date; toResponseDueAt?: Date } }[] = [];
      let previous: Deadlines = state;
      for (const e of t.events) {
        const to = priorities.get(e.toPriorityId ?? -1);
        if (!to) throw new Error(`${t.number}: prioridade do evento ${e.id} não encontrada.`);
        const hadResponse = t.firstResponseAt !== null && t.firstResponseAt.getTime() < e.createdAt.getTime();
        const next = deadlinesOnPriorityChange({ openedAt: t.openedAt, ...previous }, currentPriority, to, e.createdAt);
        const response = hadResponse ? previous.responseDueAt : next.responseDueAt;
        const data: (typeof eventUpdates)[number]["data"] = { fromDueAt: previous.dueAt, toDueAt: next.dueAt };
        if (!responded) {
          data.fromResponseDueAt = previous.responseDueAt;
          data.toResponseDueAt = response;
        }
        if (!same(e.fromDueAt, data.fromDueAt) || !same(e.toDueAt, data.toDueAt) || (!responded && (!same(e.fromResponseDueAt, data.fromResponseDueAt!) || !same(e.toResponseDueAt, data.toResponseDueAt!)))) {
          eventUpdates.push({ id: e.id, data });
        }
        previous = { dueAt: next.dueAt, responseDueAt: response };
        currentPriority = to;
      }
      const dueAt = previous.dueAt;
      const responseDueAt = responded ? t.responseDueAt : previous.responseDueAt;
      if (dueAt.getTime() < t.dueAt.getTime() || responseDueAt.getTime() < t.responseDueAt.getTime()) {
        skipped.push(`${t.number} (novo prazo ficaria antes do gravado)`);
        continue;
      }
      if (same(dueAt, t.dueAt) && same(responseDueAt, t.responseDueAt) && eventUpdates.length === 0) continue;

      changed++;
      console.log(`${t.number}  prazo ${fmt(t.dueAt)} → ${fmt(dueAt)}  ·  resposta ${fmt(t.responseDueAt)} → ${fmt(responseDueAt)}${eventUpdates.length ? `  ·  ${eventUpdates.length} evento(s) de prioridade ajustado(s)` : ""}`);
      if (apply) {
        await db.$transaction([
          db.ticket.update({ where: { id: t.id }, data: { dueAt, responseDueAt } }),
          ...eventUpdates.map((u) => db.ticketEvent.update({ where: { id: u.id }, data: u.data })),
        ]);
      }
    }
    console.log(`\n${tickets.length} PR(s) em atendimento, ${changed} ${apply ? "atualizado(s)" : "seriam atualizado(s)"}.`);
    if (skipped.length) console.log(`Não tocados: ${skipped.join("; ")}`);
    if (!apply && changed > 0) console.log("Para gravar: npm run prazos:recalcular -- --aplicar");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
