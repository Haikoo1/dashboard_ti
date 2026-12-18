// Página de abertura de PR: confere os pré-requisitos e monta o formulário.
import { NO_OWNER_MESSAGE } from "@/modules/people/owner";
import { ArrowLeft, Settings, UserRoundSearch } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { getTicketPrinterOptions } from "@/modules/printers/queries/tickets";
import { getCurrentUser } from "@/modules/people/current-user";
import { listRequesters } from "../queries/list";
import { NewTicketForm, type NewTicketOptions } from "./new-ticket-form";

export async function NewTicketView({ printer }: { printer?: string | string[] }) {
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;

  const actor = await getCurrentUser();
  if (!actor) {
    return (
      <Prerequisite
        icon={<UserRoundSearch className="size-7" strokeWidth={1.6} />}
        title="Conta não encontrada"
        text={NO_OWNER_MESSAGE}
      />
    );
  }

  const [requesters, sectors, categories, priorities, printers] = await Promise.all([
    listRequesters(db),
    db.sector.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.category.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.priority.findMany({
      where: { active: true },
      orderBy: { level: "asc" },
      select: { id: true, name: true, color: true, level: true, responseSlaMinutes: true, resolutionSlaMinutes: true },
    }),
    getTicketPrinterOptions(db),
  ]);
  const initialPrinterId = printers.find((p) => String(p.id) === printer)?.id;

  if (sectors.length === 0 || categories.length === 0 || priorities.length === 0) {
    return (
      <Prerequisite
        icon={<Settings className="size-7" strokeWidth={1.6} />}
        title="Faltam cadastros para abrir PRs"
        text={
          sectors.length === 0
            ? "Cadastre ao menos um setor: todo PR registra o setor de quem pede."
            : "As categorias e prioridades não foram encontradas. Rode npm run db:seed para cadastrá-las."
        }
        action={{ href: "/configuracoes/setores", label: "Ir para Configurações" }}
      />
    );
  }

  const options: NewTicketOptions = {
    requesters,
    sectors,
    categories,
    priorities,
    printers,
    initialPrinterId,
  };
  // A chave recria o formulário quando o estado inicial muda (usuário atual ou impressora do endereço).
  return <NewTicketForm key={`${actor.id}-${initialPrinterId ?? ""}`} options={options} />;
}

function Prerequisite({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: { href: string; label: string };
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-gold-line bg-gold-soft text-gold">{icon}</span>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{text}</p>
      {action && (
        <Link href={action.href} className="mt-5 inline-block rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
          {action.label}
        </Link>
      )}
    </section>
  );
}

export function BackToList() {
  return (
    <Link href="/prs" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text">
      <ArrowLeft className="size-3.5" aria-hidden />
      Voltar para a listagem
    </Link>
  );
}
