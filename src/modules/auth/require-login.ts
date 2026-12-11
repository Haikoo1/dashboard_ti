// Segunda conferência, dentro do servidor: o proxy já barra quem não entrou, mas uma Server Action
// pode ser chamada por outro endereço, então cada uma confere a sessão de novo.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SESSION_COOKIE, gate, loginConfig } from "./domain/login";

export async function requireLogin(): Promise<void> {
  // A validade da sessão usa a hora atual, então só pode ser conferida na requisição, nunca na
  // pré-renderização. Isso também marca a página como dinâmica na compilação.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (gate(loginConfig(), token, process.env.NODE_ENV === "production") !== "allow") redirect("/login");
}
