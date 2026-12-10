// Página de notificações: as abertas (o que ainda pede atenção), o histórico (já resolvidas)
// e as preferências (quais tipos mostrar).
import { Bell } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { requireLogin } from "@/modules/auth/require-login";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionEmpty } from "@/modules/dashboard/components/section-card";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { NOTIFICATIONS_PAGE_SIZE, countUnread, listNotifications, type NotificationPage, type NotificationView } from "../inbox";
import { syncOnce } from "../load";
import { mutedKinds } from "../preferences";
import { KIND } from "./kinds";
import { LIST_ID } from "./list-id";
import { PreferencesPanel } from "./preferences-panel";
import { MarkAllReadButton, MarkReadButton } from "./read-buttons";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

type Tab = NotificationView | "preferencias";

const href = (view: Tab, page = 1) => {
  const params = new URLSearchParams();
  if (view !== "abertas") params.set("ver", view);
  if (page > 1) params.set("pagina", String(page));
  const text = params.toString();
  return text ? `/notificacoes?${text}` : "/notificacoes";
};

export async function NotificationsView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  await requireLogin();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;

  const ver = first(searchParams.ver);
  if (ver === "preferencias") {
    const muted = await mutedKinds(db).catch((e: unknown) => {
      console.error(e);
      return null;
    });
    if (!muted) return <LoadFailed />;
    return (
      <div className="space-y-4">
        <Tabs current="preferencias" />
        <PreferencesPanel muted={muted} />
      </div>
    );
  }

  const view: NotificationView = ver === "historico" ? "historico" : "abertas";
  let page: NotificationPage;
  let unread: number;
  let hidden: number;
  // Se a atualização falhar (banco lento), a página ainda mostra o que já está gravado.
  await syncOnce().catch((e: unknown) => console.error(e));
  try {
    page =await listNotifications(db, { view, page: Number(first(searchParams.pagina) || 1) });
    unread = await countUnread(db);
    hidden = (await mutedKinds(db)).length;
  } catch (e) {
    console.error(e);
    return <LoadFailed />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs current={view} />
        {view === "abertas" && unread > 0 && <MarkAllReadButton />}
      </div>

      {view === "abertas" && hidden > 0 && (
        <p className="text-xs text-faint">
          {hidden === 1 ? "1 tipo de aviso está desligado" : `${hidden} tipos de aviso estão desligados`}.{" "}
          <Link href={href("preferencias")} className="text-gold hover:underline">
            Ver preferências
          </Link>
        </p>
      )}

      {page.total === 0 ? (
        <div className="flex rounded-xl border border-border bg-surface p-4">
          <SectionEmpty
            icon={<Bell className="size-5" aria-hidden />}
            title={view === "abertas" ? "Nada pedindo atenção" : "Histórico vazio"}
            hint={
              view === "abertas"
                ? "Avisamos aqui quando um PR atrasar, um toner ficar baixo ou uma manutenção parar."
                : "As notificações resolvidas aparecem aqui."
            }
          />
        </div>
      ) : (
        <section
          id={LIST_ID}
          tabIndex={-1}
          aria-label={view === "abertas" ? "Notificações abertas" : "Notificações resolvidas"}
          className="overflow-hidden rounded-xl border border-border bg-surface"
        >
          <ul className="divide-y divide-border">
            {page.items.map((n) => {
              const kind = KIND[n.kind];
              const unreadItem = !n.readAt && !n.resolvedAt;
              return (
                <li key={n.id} className={cn("flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap sm:px-5", unreadItem && "bg-gold-soft")}>
                  <kind.icon className={cn("mt-0.5 size-4 shrink-0", kind.tone)} aria-label={kind.label} />
                  <div className="min-w-0 flex-1">
                    <Link href={n.href} className={cn("text-sm break-words hover:text-gold hover:underline", unreadItem ? "font-semibold" : "text-muted")}>
                      {n.title}
                    </Link>
                    <p className="mt-0.5 text-xs break-words text-muted">{n.detail}</p>
                    <p className="mt-1 text-[11px] text-faint">
                      {unreadItem && <span className="mr-2 font-semibold text-gold">Não lida</span>}
                      Avisado em {formatDateTime(n.createdAt)}
                      {n.resolvedAt && <> · Resolvido em {formatDateTime(n.resolvedAt)}</>}
                    </p>
                  </div>
                  {/* No celular o botão vai para a linha de baixo, para não espremer o texto. */}
                  {unreadItem && (
                    <div className="w-full pl-7 sm:w-auto sm:pl-0">
                      <MarkReadButton id={n.id} title={n.title} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination page={page.page} pageCount={page.pageCount} pageSize={NOTIFICATIONS_PAGE_SIZE} total={page.total} href={(p) => href(view, p)} noun="notificações" />
        </section>
      )}
    </div>
  );
}

const TABS: [Tab, string][] = [
  ["abertas", "Abertas"],
  ["historico", "Histórico"],
  ["preferencias", "Preferências"],
];

function Tabs({ current }: { current: Tab }) {
  return (
    <nav aria-label="Notificações" className="flex w-fit gap-1 rounded-lg border border-border bg-surface p-1 text-xs">
      {TABS.map(([tab, label]) => (
        <Link
          key={tab}
          href={href(tab)}
          aria-current={tab === current ? "page" : undefined}
          className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", tab === current ? "bg-surface-3 text-text" : "text-muted hover:text-text")}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function LoadFailed() {
  return <PrintersNotice title="Não foi possível carregar as notificações" message="Tente novamente em instantes. Se continuar, confira se o banco está atualizado." />;
}
