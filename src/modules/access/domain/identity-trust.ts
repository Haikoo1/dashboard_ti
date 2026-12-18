// Trava de credenciais reais.
//
// O banco REAL só guarda e revela senhas para uma requisição com sessão de login válida (cookie
// assinado, dentro da validade). Sem sessão, fora de uma requisição (script, build) ou com o login
// mal configurado, a trava fica fechada. Demonstração e testes aceitam só dados fictícios.
//
// Quem chama NÃO informa ambiente nem confiança: `assertVaultAllowed(db)` descobre o ambiente
// no próprio banco em uso e consulta a sessão sozinho. Falha fechado: na dúvida, é "real".
//
// Outras proteções ficam fora daqui: a chave do cofre (só em Production na Vercel), a senha pedida
// de novo a cada revelação (modules/auth/reauth.ts) e a regra de Firewall da Vercel.
import { unstable_rethrow } from "next/navigation";
import { hasValidSession } from "@/modules/auth/session-trust";
import type { PrismaClient } from "@/generated/prisma/client";
import { VaultError, issueVaultContext, loadKeyring, type VaultContext, type VaultEnvironment } from "./crypto";

export type { VaultEnvironment } from "./crypto";

/**
 * Única chave de liga/desliga da trava: a requisição atual tem sessão válida? Não guarde nem
 * "cacheie" o resultado. Qualquer erro ao conferir fecha a trava.
 */
export async function isIdentityTrusted(check: () => Promise<boolean> = hasValidSession): Promise<boolean> {
  try {
    return await check();
  } catch (e) {
    unstable_rethrow(e); // sinais internos do Next (renderização dinâmica) precisam passar
    return false;
  }
}

type Signals = { databaseName: string; dataMode: string | undefined; underTest: boolean };

/**
 * Ambiente a partir de sinais que precisam CONCORDAR. Qualquer divergência vira "real":
 * - test: executando sob teste automatizado E banco terminando em _test;
 * - demo: APP_DATA_MODE=demo E banco terminando em _demo.
 */
export function environmentFromSignals({ databaseName, dataMode, underTest }: Signals): VaultEnvironment {
  if (underTest && databaseName.endsWith("_test")) return "test";
  if (dataMode === "demo" && databaseName.endsWith("_demo")) return "demo";
  return "real";
}

type Probe = Pick<PrismaClient, "$queryRaw">;

/** Teste automatizado: NODE_ENV=test, ou VITEST fora de produção (o build de produção fixa NODE_ENV). */
function isUnderTest(): boolean {
  const nodeEnv = process.env.NODE_ENV;
  return nodeEnv === "test" || (process.env.VITEST === "true" && nodeEnv !== "production");
}

/** Nome do banco realmente conectado (e não o da URL do .env, que pode divergir). */
export async function resolveVaultEnvironment(db: Probe): Promise<VaultEnvironment> {
  const rows = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  return environmentFromSignals({
    databaseName: rows[0]?.name ?? "",
    dataMode: process.env.APP_DATA_MODE,
    underTest: isUnderTest(),
  });
}

export type SecretsPolicy = {
  allowed: boolean;
  /** Só dados fictícios: a tela avisa e ninguém deve cadastrar credencial verdadeira. */
  fictitiousOnly: boolean;
  reason: "OK" | "REAL_SEM_AUTENTICACAO";
};

/** Regra pura (usada pela tela e pelos testes). Para proteger operações, use assertVaultAllowed. */
export function secretsPolicy(environment: VaultEnvironment, identityTrusted: boolean): SecretsPolicy {
  if (environment !== "real") return { allowed: true, fictitiousOnly: true, reason: "OK" };
  if (!identityTrusted) return { allowed: false, fictitiousOnly: false, reason: "REAL_SEM_AUTENTICACAO" };
  return { allowed: true, fictitiousOnly: false, reason: "OK" };
}

export const SECRETS_BLOCKED_MESSAGE = "Guardar e consultar senhas no banco real exige entrar no sistema. Faça login de novo e tente outra vez.";

/**
 * Chamada antes de cifrar, decifrar ou revelar qualquer segredo, com o MESMO cliente de banco (ou
 * transação) da operação. Devolve o contexto do cofre (ambiente + chaves), a única forma de
 * cifrar ou decifrar. Não guarde o contexto entre requisições: peça de novo a cada operação.
 */
export async function assertVaultAllowed(
  db: Probe,
  env: Record<string, string | undefined> = process.env,
  trusted: () => Promise<boolean> = isIdentityTrusted,
): Promise<VaultContext> {
  const environment = await resolveVaultEnvironment(db);
  if (!secretsPolicy(environment, await trusted()).allowed) throw new VaultError("SEGREDO_BLOQUEADO", SECRETS_BLOCKED_MESSAGE);
  return issueVaultContext(environment, loadKeyring(environment, env));
}
