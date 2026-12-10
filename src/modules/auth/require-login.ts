// Segunda conferência, dentro do servidor: o proxy já barra quem não entrou, mas uma Server Action
// pode ser chamada por outro endereço, então cada uma confere a sessão de novo.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, gate, loginConfig } from "./domain/login";

export async function requireLogin(): Promise<void> {
  // Ler o cookie vem primeiro: é o que marca a página como dinâmica na compilação.
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (gate(loginConfig(), token, process.env.NODE_ENV === "production") !== "allow") redirect("/login");
}
