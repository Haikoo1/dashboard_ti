// Pergunta ao servidor, a cada operação, se esta requisição tem uma sessão de login válida.
// Usada pela trava do cofre (access/domain/identity-trust.ts). Não guarde o resultado.
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { SESSION_COOKIE, gate, loginConfig } from "./domain/login";

/** true só com o login configurado e o cookie de sessão assinado e dentro da validade. */
export async function hasValidSession(): Promise<boolean> {
  try {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    return gate(loginConfig(), token) === "allow";
  } catch (e) {
    unstable_rethrow(e); // sinais internos do Next (renderização dinâmica) precisam passar
    return false; // fora de uma requisição (testes, scripts) não existe sessão
  }
}
