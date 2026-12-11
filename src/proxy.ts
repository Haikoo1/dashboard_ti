// Porta de entrada do sistema: roda antes de qualquer página, ação ou download.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, gate, loginConfig } from "@/modules/auth/domain/login";

const NOT_CONFIGURED =
  "Login não configurado. Gere os valores com npm run login:senha e cadastre LOGIN_USUARIO, LOGIN_SENHA_HASH e SESSAO_SEGREDO nas variáveis de ambiente.";

export function proxy(request: NextRequest) {
  const decision = gate(loginConfig(), request.cookies.get(SESSION_COOKIE)?.value, process.env.NODE_ENV === "production");
  if (decision === "misconfigured") return plain(503, NOT_CONFIGURED);
  if (decision === "allow" || request.nextUrl.pathname === "/login") return NextResponse.next();
  if (request.method !== "GET" && request.method !== "HEAD") return refuse(request);
  return NextResponse.redirect(new URL("/login", request.url));
}

/**
 * Recusa um envio sem sessão. Quando ele vem de um formulário ou botão do próprio sistema (Server
 * Action), o cabeçalho abaixo, que o Next lê no navegador, leva à tela de login em vez de quebrar a
 * página. É um detalhe interno do Next: se mudar numa atualização, o envio continua recusado.
 */
function refuse(request: NextRequest) {
  const response = plain(401, "Entre no sistema para continuar.");
  if (request.headers.has("next-action")) response.headers.set("x-action-redirect", "/login;replace");
  return response;
}

function plain(status: number, message: string) {
  return new NextResponse(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export const config = {
  // Só os arquivos estáticos do próprio sistema ficam de fora.
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr|icon.svg).*)"],
};
