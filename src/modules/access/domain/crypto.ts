// Criptografia do cofre de acessos: AES-256-GCM (criptografia autenticada) com `node:crypto`.
//
// - A chave vem do ambiente, nunca do banco nem do código, e é DIFERENTE por ambiente
//   (ACESSOS_CHAVE = real, ACESSOS_CHAVE_DEMO, ACESSOS_CHAVE_TESTE). O mesmo .env serve aos três
//   bancos, por isso cada um tem a sua variável.
// - Chaves antigas (para trocar de chave) ficam em <VARIÁVEL>_ANTERIORES, separadas por vírgula.
//   Cada cifrado traz o id da chave usada; chave desconhecida dá um erro próprio.
// - Cada cifra usa IV aleatório de 12 bytes; a tag de 16 bytes detecta qualquer alteração.
// - O "dado associado" (AAD) amarra o cifrado ao ambiente, ao registro e ao campo: copiar o
//   cifrado de outro registro ou de outro banco faz a decifragem falhar.
// - Formato gravado: `v1:<idChave>:<iv>:<tag>:<cifrado>` (base64url).
// - Mensagens de erro são fixas: nunca incluem segredo, cifrado ou chave.
//
// REGRA PARA GRAVAR: o AAD usa o id do acesso, que só existe depois do insert. O service insere o
// acesso (tabela acessos, sem senha) e, na MESMA transação, cifra com o id e grava em acesso_segredos.
// Nunca cifre com AAD provisório nem grave a senha em claro "para atualizar depois".
// A senha é texto JavaScript e não pode ser apagada da memória: evite copiá-la, registrá-la ou
// devolvê-la a quem não pediu.
//
// Criptografar protege o dado parado (banco, backup). Não identifica quem pede o segredo:
// isso é papel da autenticação (Etapa 12) e da trava em identity-trust.ts.
//
// Cifrar e decifrar exigem um `VaultContext`, que SÓ a trava (assertVaultAllowed) emite: ele
// carrega o ambiente e as chaves daquele banco, então não dá para cifrar sem passar pela trava
// nem misturar chave de um ambiente com AAD de outro. Só o service do cofre deve importar este
// arquivo; `issueVaultContext` é exclusivo de identity-trust.ts. O cofre guarda só senhas de
// "acesso" (a entidade é fixa no AAD).
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export type VaultEnvironment = "real" | "demo" | "test";

export const KEY_VARIABLES: Record<VaultEnvironment, string> = {
  real: "ACESSOS_CHAVE",
  demo: "ACESSOS_CHAVE_DEMO",
  test: "ACESSOS_CHAVE_TESTE",
};

/** Limite em bytes UTF-8 (cerca de 1000 caracteres comuns). */
export const MAX_SECRET_BYTES = 4096;

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_PAYLOAD_LENGTH = 2 * MAX_SECRET_BYTES + 200;
const B64URL = /^[A-Za-z0-9_-]+$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type VaultErrorCode =
  | "CHAVE_AUSENTE"
  | "CHAVE_INVALIDA"
  | "CHAVE_DESCONHECIDA"
  | "SEGREDO_BLOQUEADO"
  | "DADOS_INVALIDOS"
  | "FALHA_DECIFRAR";

export class VaultError extends Error {
  constructor(
    readonly code: VaultErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "VaultError";
  }
}

export type VaultKey = { readonly id: string; readonly bytes: Buffer };
export type VaultKeyring = { readonly current: VaultKey; readonly previous: readonly VaultKey[] };

/** Dado associado: só `buildAad` produz um valor deste tipo. */
type Aad = string & { readonly __brand: "Aad" };

function parseKey(raw: string, variable: string): VaultKey {
  const bytes = BASE64.test(raw) ? Buffer.from(raw, "base64") : null;
  // Estrito: o texto precisa ser exatamente a forma canônica da chave (sem sobras, com padding).
  if (!bytes || bytes.length !== KEY_BYTES || bytes.toString("base64") !== raw) {
    throw new VaultError("CHAVE_INVALIDA", `A chave do cofre (${variable}) deve ter 32 bytes em base64. Veja o .env.example.`);
  }
  // Id por HMAC com separação de domínio: identifica a chave sem revelá-la.
  const id = createHmac("sha256", bytes).update("gestao-ti/vault-key-id/v1").digest("hex").slice(0, 8);
  return { id, bytes };
}

/** Lê e valida as chaves do ambiente. Sem chave válida o cofre fica fechado (nunca há chave padrão). */
export function loadKeyring(environment: VaultEnvironment, env: Record<string, string | undefined> = process.env): VaultKeyring {
  const variable = KEY_VARIABLES[environment];
  const raw = env[variable]?.trim();
  if (!raw) throw new VaultError("CHAVE_AUSENTE", `Chave do cofre não configurada (${variable}). Veja o .env.example.`);
  const current = parseKey(raw, variable);
  const previousRaw = env[`${variable}_ANTERIORES`]?.trim();
  const previous = previousRaw
    ? previousRaw
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => parseKey(p, `${variable}_ANTERIORES`))
    : [];
  const ids = [current, ...previous].map((k) => k.id);
  if (new Set(ids).size !== ids.length) throw new VaultError("CHAVE_INVALIDA", `Há chaves repetidas em ${variable}. Veja o .env.example.`);
  return { current, previous };
}

/** Dado associado: amarra o cifrado ao ambiente, ao registro e ao campo. Exportado só para testes. */
export function buildAad(environment: VaultEnvironment, recordId: number, field: string): Aad {
  if (!(environment in KEY_VARIABLES) || !Number.isSafeInteger(recordId) || recordId <= 0 || !/^[a-z_]{1,30}$/.test(field)) {
    throw new VaultError("DADOS_INVALIDOS", "Identificação do segredo inválida.");
  }
  return `gestao-ti:${environment}:acesso:${recordId}:${field}:${VERSION}` as Aad;
}

/** Contexto de uso do cofre: ambiente + chaves daquele banco. Só `issueVaultContext` cria um. */
export type VaultContext = { readonly environment: VaultEnvironment; readonly keyring: VaultKeyring };
const issued = new WeakSet<object>();

/** EXCLUSIVO de identity-trust.ts (assertVaultAllowed): emite o contexto depois da trava. */
export function issueVaultContext(environment: VaultEnvironment, keyring: VaultKeyring): VaultContext {
  const ctx: VaultContext = Object.freeze({ environment, keyring });
  issued.add(ctx);
  return ctx;
}

function requireContext(ctx: VaultContext): void {
  if (!ctx || !issued.has(ctx)) throw new VaultError("SEGREDO_BLOQUEADO", "O cofre só pode ser usado depois da verificação de acesso.");
}

export function encryptSecret(plain: string, ctx: VaultContext, recordId: number, field: string): string {
  requireContext(ctx);
  const aad = buildAad(ctx.environment, recordId, field);
  const keyring = ctx.keyring;
  // Espaços valem: não se faz trim nem normalização na senha.
  if (typeof plain !== "string" || plain.length === 0 || !plain.isWellFormed() || Buffer.byteLength(plain, "utf8") > MAX_SECRET_BYTES) {
    throw new VaultError("DADOS_INVALIDOS", "A senha está vazia, tem caracteres inválidos ou é grande demais.");
  }
  const key = keyring.current;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key.bytes, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, key.id, iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(":");
}

const FAIL = () => new VaultError("FALHA_DECIFRAR", "Não foi possível recuperar a senha guardada.");

/** Decodifica base64url só se a forma for exatamente a canônica. */
function strictBase64url(text: string): Buffer | null {
  if (!B64URL.test(text)) return null;
  const buf = Buffer.from(text, "base64url");
  return buf.toString("base64url") === text ? buf : null;
}

export function decryptSecret(payload: string, ctx: VaultContext, recordId: number, field: string): string {
  requireContext(ctx);
  const aad = buildAad(ctx.environment, recordId, field);
  const keyring = ctx.keyring;
  if (typeof payload !== "string" || payload.length > MAX_PAYLOAD_LENGTH) throw FAIL();
  const parts = payload.split(":");
  if (parts.length !== 5 || parts[0] !== VERSION) throw FAIL();
  const iv = strictBase64url(parts[2]);
  const tag = strictBase64url(parts[3]);
  const encrypted = strictBase64url(parts[4]);
  if (!iv || !tag || !encrypted || iv.length !== IV_BYTES || tag.length !== TAG_BYTES || encrypted.length === 0) throw FAIL();
  const key = [keyring.current, ...keyring.previous].find((k) => k.id === parts[1]);
  if (!key) throw new VaultError("CHAVE_DESCONHECIDA", "A senha foi cifrada com uma chave que não está configurada.");
  try {
    const decipher = createDecipheriv(ALGORITHM, key.bytes, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    // Erro interno do OpenSSL descartado de propósito: não vaza nada sobre o conteúdo.
    throw FAIL();
  }
}
