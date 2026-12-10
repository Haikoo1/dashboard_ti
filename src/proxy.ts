// Porta de entrada do sistema: roda antes de qualquer página, ação ou download.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, gate, loginConfig } from "@/modules/auth/domain/login";

const NOT_CONFIGURED =
  "Login não configurado. Rode npm run login:senha e defina LOGIN_USUARIO, LOGIN_SENHA_HASH e SESSAO_SEGREDO.";

export function proxy(request: NextRequest) {
  const decision = gate(loginConfig(), request.cookies.get(SESSION_COOKIE)?.value, process.env.NODE_ENV === "production");
  if (decision === "misconfigured") return plain(503, NOT_CONFIGURED);
  if (decision === "allow" || request.nextUrl.pathname === "/login") return NextResponse.next();
  if (request.method !== "GET" && request.method !== "HEAD") return plain(401, "Entre no sistema para continuar.");
  return NextResponse.redirect(new URL("/login", request.url));
}

function plain(status: number, message: string) {
  return new NextResponse(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export const config = {
  // Só os arquivos estáticos do próprio sistema ficam de fora.
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr|icon.svg).*)"],
};
