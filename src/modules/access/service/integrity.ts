// Conferência do cofre de acessos (SOMENTE LEITURA), para o `npm run db:check`.
// Refaz, pelo histórico de eventos, o que deveria estar gravado e compara com o que está. Nunca
// decifra nada nem devolve cifrado, senha ou texto de campo: só números, ids e frases fixas.
// Fica na pasta do service porque é a única que pode tocar a tabela das senhas.
import type { PrismaClient } from "@/generated/prisma/client";
import { urlProblem } from "../domain/schemas";

export type AccessIntegrity = {
  /** false quando o banco ainda não recebeu a migration do cofre (nada a conferir). */
  installed: boolean;
  accesses: number;
  secrets: number;
  events: number;
  /** Identificadores (8 hex, não secretos) das chaves usadas nos cifrados guardados. */
  keyIds: string[];
  problems: { name: string; problems: string[] }[];
};

const SECRET_EVENTS = ["SENHA_DEFINIDA", "SENHA_ALTERADA", "SENHA_APAGADA"] as const;
const STATE_EVENTS = ["CRIADO", ...SECRET_EVENTS, "ARQUIVADO", "REATIVADO"] as const;
/**
 * Mesmo padrão do CHECK do banco e de internal/secret-store (um teste confere que os três coincidem):
 * v1:idChave:iv:tag:cifrado, nada de texto puro.
 */
export const CIPHER_FORMAT_SQL = "^v1:[0-9a-f]{8}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{21}[AQgw]:[A-Za-z0-9_-]+$";

export async function checkAccessIntegrity(db: PrismaClient): Promise<AccessIntegrity> {
  const [table] = await db.$queryRaw<{ found: string | null }[]>`SELECT to_regclass('public.acessos')::text AS found`;
  if (!table?.found) return { installed: false, accesses: 0, secrets: 0, events: 0, keyIds: [], problems: [] };

  // Coluna do cifrado: só se olha o formato e o id da chave, dentro do banco; o valor não sai de lá.
  // O id da chave só é lido de linhas no formato certo: numa linha corrompida (texto puro com ":") o
  // pedaço do meio seria um trecho do valor gravado. Um teste trava as únicas consultas permitidas aqui.
  const malformed = await db.$queryRaw<{ id: number }[]>`SELECT acesso_id AS id FROM acesso_segredos WHERE senha_cifrada !~ ${CIPHER_FORMAT_SQL}`;
  const keys = await db.$queryRaw<{ keyId: string }[]>`SELECT DISTINCT split_part(senha_cifrada, ':', 2) AS "keyId" FROM acesso_segredos WHERE senha_cifrada ~ ${CIPHER_FORMAT_SQL} ORDER BY 1`;
  const malformedIds = new Set(malformed.map((m) => m.id));

  const accesses = await db.access.findMany({
    orderBy: { id: "asc" },
    select: { id: true, url: true, status: true, archivedAt: true, archivedById: true, secret: { select: { accessId: true } } },
  });
  const events = await db.accessEvent.findMany({
    where: { accessId: { not: null }, type: { in: [...STATE_EVENTS] } },
    orderBy: { id: "asc" },
    select: { accessId: true, type: true },
  });
  const byAccess = new Map<number, string[]>();
  for (const e of events) {
    const list = byAccess.get(e.accessId!);
    if (list) list.push(e.type);
    else byAccess.set(e.accessId!, [e.type]);
  }

  const problems: { name: string; problems: string[] }[] = [];
  for (const a of accesses) {
    const found: string[] = [];
    const history = byAccess.get(a.id) ?? [];
    const created = history.filter((t) => t === "CRIADO").length;
    if (created !== 1) found.push(`${created} eventos de criação (esperado 1)`);
    else if (history[0] !== "CRIADO") found.push("o histórico não começa pela criação");
    // O histórico precisa ser uma sequência possível: só se troca ou apaga senha que existe, só se
    // guarda senha onde não há, só se reativa o que está arquivado e só se arquiva o que está ativo.
    let hasSecret = false;
    let archived = false;
    const invalid = new Set<string>();
    for (const t of history) {
      if (t === "SENHA_DEFINIDA") {
        if (hasSecret) invalid.add("senha guardada onde já havia senha");
        hasSecret = true;
      } else if (t === "SENHA_ALTERADA" || t === "SENHA_APAGADA") {
        if (!hasSecret) invalid.add("senha trocada ou apagada sem ter sido guardada");
        hasSecret = t === "SENHA_ALTERADA";
      } else if (t === "ARQUIVADO") {
        if (archived) invalid.add("arquivado duas vezes seguidas");
        archived = true;
      } else if (t === "REATIVADO") {
        if (!archived) invalid.add("reativado sem estar arquivado");
        archived = false;
      }
      // Apagar vale sempre (inclusive arquivado); guardar e trocar, só com o acesso ativo.
      if (archived && (t === "SENHA_DEFINIDA" || t === "SENHA_ALTERADA")) invalid.add("senha guardada ou trocada com o acesso arquivado");
    }
    found.push(...invalid);

    const lastSecret = history.filter((t) => (SECRET_EVENTS as readonly string[]).includes(t)).at(-1);
    const shouldHaveSecret = lastSecret !== undefined && lastSecret !== "SENHA_APAGADA";
    if (shouldHaveSecret && !a.secret) found.push("o histórico diz que há senha guardada, mas não há");
    if (!shouldHaveSecret && a.secret) found.push("há senha guardada que o histórico não explica");
    if (a.secret && malformedIds.has(a.id)) found.push("a senha guardada não está no formato cifrado esperado");

    const lastArchive = history.filter((t) => t === "ARQUIVADO" || t === "REATIVADO").at(-1);
    if ((lastArchive === "ARQUIVADO") !== (a.status === "ARQUIVADO")) found.push("a situação não confere com o histórico de arquivamento");
    if (a.status === "ARQUIVADO" && (!a.archivedAt || !a.archivedById)) found.push("arquivado sem data ou sem responsável");
    if (a.status !== "ARQUIVADO" && (a.archivedAt || a.archivedById)) found.push("tem dados de arquivamento mas não está arquivado");
    if (a.url && urlProblem(a.url) !== null) found.push("o endereço não passa nas regras atuais (pode ter senha ou token): edite o acesso");
    if (found.length > 0) problems.push({ name: `#${a.id}`, problems: found });
  }

  // Cifrado sem acesso correspondente não pode existir (a chave estrangeira impede), mas confere-se.
  const known = new Set(accesses.map((a) => a.id));
  const orphans = (await db.$queryRaw<{ id: number }[]>`SELECT acesso_id AS id FROM acesso_segredos`).filter((s) => !known.has(s.id));
  for (const o of orphans) problems.push({ name: `#${o.id}`, problems: ["senha guardada sem acesso"] });

  // Eventos que exigem acesso e autor (só a negação pode não ter).
  const loose = await db.accessEvent.count({ where: { type: { not: "ACESSO_NEGADO" }, OR: [{ accessId: null }, { actorId: null }] } });
  if (loose > 0) problems.push({ name: "eventos", problems: [`${loose} eventos sem acesso ou sem autor (só ACESSO_NEGADO pode)`] });

  return {
    installed: true,
    accesses: accesses.length,
    secrets: accesses.filter((a) => a.secret).length,
    events: await db.accessEvent.count(),
    keyIds: keys.map((k) => k.keyId),
    problems,
  };
}
