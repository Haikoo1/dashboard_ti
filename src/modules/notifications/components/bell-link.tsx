"use client";

// Sino da barra superior. Com o sistema aberto, pergunta o número de não lidas de tempos em tempos.
// Não recarrega a página: recarregar contaria consultas a mais no cofre e na Base de Conhecimento.
import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { unreadCountAction } from "../actions";

const POLL_MS = 2 * 60_000;
/** Trocar de aba várias vezes seguidas não repete a consulta. */
const MIN_GAP_MS = 30_000;

/** Número vindo do servidor; `at` muda a cada renderização, para ele valer sobre o que foi consultado antes. */
export type BellSnapshot = { unread: number | null; at: number };

export function BellLink({ snapshot }: { snapshot: BellSnapshot }) {
  const [state, setState] = useState(snapshot);
  if (snapshot.at > state.at) setState(snapshot);

  useEffect(() => {
    let last = Date.now();
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      // Sem rede: mantém o último número. Com a sessão vencida, o proxy leva a página para o login.
      const unread = await unreadCountAction().catch(() => null);
      if (unread !== null) setState((previous) => ({ unread, at: previous.at }));
    };
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const unread = state.unread ?? 0;
  const label =
    state.unread === null ? "Notificações (indisponíveis no momento)" : unread === 0 ? "Notificações: nenhuma não lida" : `Notificações: ${unread} ${unread === 1 ? "não lida" : "não lidas"}`;

  return (
    <Link
      href="/notificacoes"
      aria-label={label}
      title={label}
      className="relative grid size-9 place-items-center rounded-lg border border-border bg-surface text-muted transition-colors hover:bg-surface-3 hover:text-text"
    >
      <Bell className="size-[18px]" aria-hidden />
      {unread > 0 && (
        <span aria-hidden className="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-bg">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
