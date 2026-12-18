// Busca o dono do sistema para o menu da conta, na barra superior.
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "../current-user";
import { AccountMenu, Avatar } from "./account-menu";

export async function CurrentUserMenu() {
  await connection(); // sem isto o build consultaria o banco
  const current = await getCurrentUser().catch((e: unknown) => {
    unstable_rethrow(e); // o redirecionamento para o login não é "banco desligado"
    return undefined;
  });
  // Banco desligado: a página mostra a orientação; aqui só um marcador neutro.
  if (current === undefined) return <Avatar name={null} />;
  return <AccountMenu name={current?.name ?? null} />;
}

export function CurrentUserMenuFallback() {
  return <span className="block size-8 animate-pulse rounded-full bg-surface-3" aria-hidden />;
}
