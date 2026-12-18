"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { passwordLimiter } from "./limiter";
import { MAX_PASSWORD_LENGTH, SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken, limiterKey, loginConfig, verifyPassword } from "./domain/login";

export type LoginResult = { message: string };

const limiter = passwordLimiter;

export async function loginAction(_prev: LoginResult | null, form: FormData): Promise<LoginResult> {
  const config = loginConfig();
  if (config.state !== "on") return { message: "O login não está configurado neste ambiente." };

  // Na Vercel este cabeçalho é escrito por ela mesma, então quem acessa não consegue falsificar.
  const address = limiterKey((await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local");
  if (limiter.blocked(address)) return { message: "Muitas tentativas. Aguarde 15 minutos e tente de novo." };

  const user = String(form.get("user") ?? "").trim();
  const password = String(form.get("password") ?? "");
  // A senha é conferida mesmo com o usuário errado: o tempo de resposta não entrega qual dos dois falhou.
  const passwordOk = password.length <= MAX_PASSWORD_LENGTH && verifyPassword(password, config.passwordHash);
  if (!passwordOk || user !== config.user) {
    limiter.fail(address);
    return { message: "Usuário ou senha incorretos." };
  }

  limiter.reset(address);
  (await cookies()).set(SESSION_COOKIE, createSessionToken(config), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE,
  });
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
