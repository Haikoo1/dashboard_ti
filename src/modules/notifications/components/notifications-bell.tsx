// Parte do servidor do sino: atualiza as notificações e conta as não lidas.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { requireLogin } from "@/modules/auth/require-login";
import { countUnread } from "../inbox";
import { syncOnce } from "../load";
import { BellLink, type BellSnapshot } from "./bell-link";

export async function NotificationsBell() {
  // Só na requisição: a atualização usa o horário atual, que não pode entrar na pré-renderização.
  await connection();
  // Fora do try: o redirecionamento para o login não pode ser engolido. Também vem antes de usar o banco.
  await requireLogin();
  return <BellLink snapshot={await readSnapshot()} />;
}

/** Banco desligado ou sem a tabela: o sino aparece sem número, o resto da página segue. */
async function readSnapshot(): Promise<BellSnapshot> {
  const unread = await syncOnce()
    .then(() => countUnread(db))
    .catch((e: unknown) => {
      console.error(e);
      return null;
    });
  return { unread, at: Date.now() };
}

export function NotificationsBellFallback() {
  return <span className="block size-9 animate-pulse rounded-lg border border-border bg-surface" aria-hidden />;
}
