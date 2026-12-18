// Pede a senha do login de novo antes de uma operação sensível (revelar uma senha do cofre).
// A senha digitada só é comparada com o resumo guardado no ambiente: nunca é registrada.
import { headers } from "next/headers";
import { confirmPassword, limiterKey, loginConfig, type Confirmation } from "./domain/login";
import { passwordLimiter } from "./limiter";

export async function confirmLoginPassword(password: string): Promise<Confirmation | "off"> {
  const config = loginConfig();
  if (config.state !== "on") return "off";
  const address = limiterKey((await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local");
  return confirmPassword(config, passwordLimiter, address, password);
}
