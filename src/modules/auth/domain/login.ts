// Login básico, para um único dono do sistema. Não há cadastro nem tabela: o usuário, o resumo
// da senha e o segredo das sessões vêm de três variáveis de ambiente (npm run login:senha).
//
// A sessão é um cookie assinado: "validade.assinatura". A assinatura inclui o usuário e o resumo
// da senha, então trocar a senha derruba todas as sessões abertas.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "sessao";

/**
 * Validade da sessão, em segundos: oito horas (um dia de trabalho). Curta de propósito: o cookie é
 * assinado e não pode ser cancelado no servidor, então o prazo é o que limita um cookie roubado.
 */
export const SESSION_MAX_AGE = 60 * 60 * 8;

const KEY_LENGTH = 32;
const MIN_SECRET_LENGTH = 32;
// Sem "$": o carregador de .env do Next trataria o trecho como nome de variável.
const HASH_FORMAT = /^scrypt:([A-Za-z0-9_-]{16,}):([A-Za-z0-9_-]{43})$/;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("base64url")}:${derive(password, salt).toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const match = HASH_FORMAT.exec(stored);
  if (!match) return false;
  return sameBytes(derive(password, Buffer.from(match[1], "base64url")), Buffer.from(match[2], "base64url"));
}

function derive(password: string, salt: Buffer): Buffer {
  return scryptSync(password.normalize("NFKC"), salt, KEY_LENGTH);
}

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export type ActiveLogin = { state: "on"; user: string; passwordHash: string; secret: string };
export type LoginConfig = ActiveLogin | { state: "off" } | { state: "invalid" };

export function loginConfig(env: Record<string, string | undefined> = process.env): LoginConfig {
  const user = env.LOGIN_USUARIO?.trim() ?? "";
  const passwordHash = env.LOGIN_SENHA_HASH?.trim() ?? "";
  const secret = env.SESSAO_SEGREDO?.trim() ?? "";
  if (!user && !passwordHash && !secret) return { state: "off" };
  if (!user || !HASH_FORMAT.test(passwordHash) || secret.length < MIN_SECRET_LENGTH) return { state: "invalid" };
  return { state: "on", user, passwordHash, secret };
}

export function createSessionToken(config: ActiveLogin, now = Date.now()): string {
  const expires = String(now + SESSION_MAX_AGE * 1000);
  return `${expires}.${sign(config, expires)}`;
}

export function isValidSessionToken(token: string | undefined, config: ActiveLogin, now = Date.now()): boolean {
  const [expires, signature, ...rest] = (token ?? "").split(".");
  if (rest.length > 0 || !signature || !/^\d+$/.test(expires)) return false;
  return sameBytes(Buffer.from(signature), Buffer.from(sign(config, expires))) && Number(expires) > now;
}

function sign({ user, passwordHash, secret }: ActiveLogin, expires: string): string {
  return createHmac("sha256", secret).update(JSON.stringify([user, passwordHash, expires])).digest("base64url");
}

export type Gate = "allow" | "login" | "misconfigured";

/** Decide se um pedido entra. Sem login configurado o sistema não abre, em nenhum ambiente. */
export function gate(config: LoginConfig, token: string | undefined): Gate {
  if (config.state !== "on") return "misconfigured";
  return isValidSessionToken(token, config) ? "allow" : "login";
}

/** Tamanho máximo aceito para a senha digitada (evita gastar processamento com texto enorme). */
export const MAX_PASSWORD_LENGTH = 200;
export type Confirmation = "ok" | "wrong" | "blocked";
/**
 * Confere a senha do login de novo, para uma operação sensível (revelar uma senha do cofre). Quem chama
 * passa o mesmo freio do login (auth/limiter.ts): depois de 5 erros seguidos o endereço fica bloqueado.
 */
export function confirmPassword(
  config: ActiveLogin,
  limiter: ReturnType<typeof attemptLimiter>,
  address: string,
  password: string,
  now = Date.now(),
): Confirmation {
  if (limiter.blocked(address, now)) return "blocked";
  if (password.length <= MAX_PASSWORD_LENGTH && verifyPassword(password, config.passwordHash)) {
    limiter.reset(address);
    return "ok";
  }
  limiter.fail(address, now);
  return "wrong";
}
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const MAX_TRACKED = 1000;

/** Em IPv6 uma só pessoa tem um bloco inteiro de endereços (/64): o freio conta o bloco. */
export function limiterKey(address: string): string {
  // Sem ":" é IPv4; com "." é um IPv4 escrito no formato IPv6.
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/**
 * Freio contra adivinhação de senha, por endereço de rede. Vive na memória do processo: em
 * hospedagem com várias instâncias ele é só um freio parcial; a proteção principal é a senha longa.
 */
export function attemptLimiter() {
  const failures = new Map<string, { count: number; until: number }>();
  const active = (key: string, now: number) => {
    const entry = failures.get(key);
    return entry && now <= entry.until ? entry : undefined;
  };
  return {
    blocked: (key: string, now = Date.now()) => (active(key, now)?.count ?? 0) >= MAX_FAILURES,
    fail(key: string, now = Date.now()) {
      const entry = active(key, now);
      if (entry) entry.count++;
      else {
        failures.delete(key); // reinsere no fim: o Map guarda a ordem de entrada
        // Memória cheia: sai só o registro mais antigo. Esvaziar tudo soltaria quem está bloqueado.
        if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value!);
        failures.set(key, { count: 1, until: now + FAILURE_WINDOW_MS });
      }
    },
    reset: (key: string) => void failures.delete(key),
  };
}
