// Trava de credenciais reais.
//
// O login do sistema é um só e não identifica cada pessoa: o "usuário atual" é um cookie que quem
// entrou troca à vontade. Criptografar a senha no banco NÃO resolve isso, porque o servidor
// decifraria a senha para quem se passasse por administrador. Por isso, enquanto a identidade
// não for confiável, o banco REAL não guarda nem revela senhas. Demonstração e testes aceitam
// só dados fictícios.
//
// Quem chama NÃO informa ambiente nem confiança: `assertVaultAllowed(db)` descobre o ambiente
// no próprio banco em uso e consulta a identidade sozinho. Falha fechado: na dúvida, é "real".
//
// Etapa 12 (Autenticação e Segurança): quando existir sessão real, `isIdentityTrusted` passa a
// depender dela (por isso já é assíncrona) e o cofre destrava sem mudar dados nem tabelas.
import type { PrismaClient } from "@/generated/prisma/client";
import { VaultError, issueVaultContext, loadKeyring, type VaultContext, type VaultEnvironment } from "./crypto";

export type { VaultEnvironment } from "./crypto";

/** Única chave de liga/desliga da trava. Não guarde nem "cacheie" o resultado. */
export async function isIdentityTrusted(): Promise<boolean> {
  return false;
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

export const SECRETS_BLOCKED_MESSAGE =
  "Guardar e consultar senhas no banco real está bloqueado até o sistema ter autenticação confiável (Etapa 12).";

/**
 * Chamada antes de cifrar, decifrar ou revelar qualquer segredo, com o MESMO cliente de banco (ou
 * transação) da operação. Devolve o contexto do cofre (ambiente + chaves), a única forma de
 * cifrar ou decifrar. Não guarde o contexto entre requisições: peça de novo a cada operação.
 */
export async function assertVaultAllowed(db: Probe, env: Record<string, string | undefined> = process.env): Promise<VaultContext> {
  const environment = await resolveVaultEnvironment(db);
  if (!secretsPolicy(environment, await isIdentityTrusted()).allowed) throw new VaultError("SEGREDO_BLOQUEADO", SECRETS_BLOCKED_MESSAGE);
  return issueVaultContext(environment, loadKeyring(environment, env));
}
