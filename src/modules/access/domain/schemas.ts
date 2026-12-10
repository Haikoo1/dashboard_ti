// Validação do cadastro de acessos e de categorias. Campo opcional vazio é gravado como nulo.
// A SENHA NÃO passa por aqui: ela tem validação própria no service do cofre, e o resto do
// cadastro ignora qualquer campo que não esteja neste schema (o objeto não repassa o que sobra).
import { z } from "zod";
import { optional, requiredId, type FormInput } from "@/modules/printers/domain/schemas";
import { ACCESS_VISIBILITIES } from "./rules";

/** Texto sem caractere nulo (o PostgreSQL recusa) e sem pares de substituição soltos. */
const clean = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .refine((s) => s.isWellFormed() && !s.includes("\u0000"), "O texto tem caracteres inválidos.");

const optionalClean = (max: number) => optional(clean(max));

const name = (max: number) =>
  z
    .string({ error: "Informe o nome." })
    .trim()
    .min(2, "Informe o nome (ao menos 2 caracteres).")
    .max(max, `Use no máximo ${max} caracteres.`)
    .refine((s) => s.isWellFormed() && !s.includes("\u0000"), "O nome tem caracteres inválidos.");

const SAFE_SCHEMES = ["http", "https", "ftp", "ftps", "sftp", "ssh", "rdp", "vnc", "smb", "telnet"];

/**
 * Controle, espaços (inclusive o sem quebra), caracteres invisíveis ou ignoráveis (largura zero,
 * preenchedores de Hangul, seletores de variação...) e de direção de texto (U+202E disfarça links).
 * Por propriedade Unicode, para não depender de uma lista de faixas que sempre esquece alguma.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}]/u;
// U+2800 (braille em branco) é um símbolo, não está nas propriedades acima, mas é um espaço visual.
const hasInvisible = (text: string) => INVISIBLE.test(text) || text.includes(String.fromCodePoint(0x2800));
const PORT_START = /^\d+(?:[/?#]|$)/;

/** Nomes de parâmetro que costumam levar senha ou token (comparados sem "-" e "_", em minúsculas). */
const SECRET_PARAMS = new Set([
  ...["senha", "password", "passwd", "pwd", "pw", "pass", "secret", "clientsecret", "apikey", "accesskey", "key"],
  ...["token", "accesstoken", "refreshtoken", "authtoken", "privatetoken", "auth", "jwt", "sig", "signature", "xamzsignature", "xamzcredential", "xamzsecuritytoken"],
]);

/** Há "nome=valor" com nome de segredo depois do "?", do "#" ou de um ";"? (`?token=` vazio não conta.) */
function hasSecretParam(value: string): boolean {
  const start = value.search(/[?#;]/);
  if (start < 0) return false;
  return value
    .slice(start + 1)
    .split(/[?#&;/]/)
    .some((pair) => {
      const equals = pair.indexOf("=");
      if (equals < 1 || equals === pair.length - 1) return false;
      let key = pair.slice(0, equals);
      try {
        key = decodeURIComponent(key);
      } catch {
        // Codificação quebrada: compara o texto como veio.
      }
      // "user[password]" e "token[]" valem pelo último nome entre colchetes.
      const last = key.split(/[[\]]/).filter(Boolean).at(-1) ?? "";
      return SECRET_PARAMS.has(last.toLowerCase().replace(/[-_]/g, ""));
    });
}

/**
 * O endereço fica em texto aberto (aparece em listas e em links). Por isso é validado por LISTA DE
 * PERMISSÃO: ou é só host, host:porta ou caminho, ou tem esquema conhecido seguido de "//".
 * Não pode trazer usuário nem senha embutidos (https://admin:senha@host, https:/admin:senha@host,
 * //admin:senha@host) nem esquema que executa código, nem parâmetro com nome de segredo (?token=,
 * #senha=). Segredo escondido com outro nome ou no meio do caminho não dá para detectar: a tela avisa.
 */
export function urlProblem(value: string): string | null {
  if (hasInvisible(value)) return "O endereço não pode ter espaços nem caracteres invisíveis.";
  if (value.includes("\\") || value.startsWith("//")) return "Endereço inválido.";
  // "esquema:123" parece host:porta, mas nestes casos é o esquema que o navegador executa ou abre.
  if (/^(javascript|data|vbscript|file|blob|mailto|tel|sms):/i.test(value)) return "Esse tipo de endereço não é permitido.";
  // Usuário e senha sem esquema (admin:senha@host) também são credencial: mensagem própria.
  if (value.split(/[/?#]/, 1)[0].includes("@")) return "Não coloque usuário nem senha no endereço. Use os campos próprios.";
  if (hasSecretParam(value)) return "Não coloque senha nem token no endereço (parâmetros como token= ou key= são recusados). Use o campo de senha.";
  const scheme = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(value);
  const hasScheme = scheme !== null && !PORT_START.test(scheme[2]); // "host:8080" não tem esquema
  let rest = value;
  if (scheme && hasScheme) {
    if (!SAFE_SCHEMES.includes(scheme[1].toLowerCase()) || !scheme[2].startsWith("//")) return "Use um endereço http, https, ftp, ssh, rdp ou similar (esquema://servidor).";
    rest = scheme[2].slice(2);
  }
  const authority = rest.split(/[/?#]/, 1)[0];
  if (authority === "") return "Informe o servidor no endereço.";
  if (authority.includes("@")) return "Não coloque usuário nem senha no endereço. Use os campos próprios.";
  try {
    const parsed = new URL(hasScheme ? value : `http://${value}`);
    if (parsed.username !== "" || parsed.password !== "") return "Não coloque usuário nem senha no endereço. Use os campos próprios.";
  } catch {
    return "Endereço inválido.";
  }
  return null;
}

/**
 * Endereço pronto para virar link, ou null se não é seguro. TODA tela que mostrar o endereço como
 * link (href) deve usar esta função, nunca o texto cru: "search-ms:1?x" é aceito como host:porta,
 * mas um navegador leria "search-ms:" como esquema e abriria outro programa. Com o prefixo
 * http:// ele vira, de fato, um host. Só devolve http(s) e os esquemas da lista de permissão.
 */
export function toHref(value: string): string | null {
  if (urlProblem(value) !== null) return null;
  const href = /^[a-z][a-z0-9+.-]*:[/][/]/i.test(value) ? value : `http://${value}`;
  try {
    return SAFE_SCHEMES.includes(new URL(href).protocol.slice(0, -1)) ? href : null;
  } catch {
    return null;
  }
}

const url = clean(500).superRefine((value, ctx) => {
  const problem = urlProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

// O navegador envia quebras de linha como CRLF: guarda-se sempre LF.
const notes = z.preprocess((v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n") : v), optionalClean(2000));

export const accessSchema = z.object({
  name: name(150),
  url: optional(url),
  username: optionalClean(200),
  description: optionalClean(500),
  notes,
  categoryId: requiredId("Escolha a categoria.").max(2_147_483_647, "Escolha a categoria."),
  visibility: z.enum(ACCESS_VISIBILITIES, { error: "Escolha quem pode ler." }).default("EQUIPE_TI"),
});
export type AccessInput = FormInput<z.input<typeof accessSchema>, "name" | "categoryId">;
export type AccessData = z.output<typeof accessSchema>;

const sortOrder = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? 0 : Number(v)),
  z.number({ error: "A ordem deve ser um número." }).int("A ordem deve ser um número inteiro.").min(0, "A ordem não pode ser negativa.").max(9999, "Ordem alta demais."),
);
const active = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

export const accessCategorySchema = z.object({ name: name(80), description: optionalClean(300), sortOrder, active });
export type AccessCategoryInput = FormInput<z.input<typeof accessCategorySchema>, "name">;

const optionalId = z.preprocess((v) => (v === "" || v === undefined || v === null ? undefined : Number(v)), z.number({ error: "Filtro inválido." }).int("Filtro inválido.").min(1, "Filtro inválido.").max(2_147_483_647, "Filtro inválido.").optional());

/** Filtros da lista de acessos. A busca NÃO olha as observações (campo de texto aberto, onde alguém pode ter colado segredo). */
export const listFiltersSchema = z.object({
  q: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(100, "Use no máximo 100 caracteres na busca.").optional()),
  categoryId: optionalId,
  status: z.enum(["ATIVO", "ARQUIVADO"], { error: "Filtro inválido." }).default("ATIVO"),
  page: z.preprocess((v) => (v === "" || v === undefined || v === null ? 1 : Number(v)), z.number({ error: "Página inválida." }).int("Página inválida.").min(1, "Página inválida.").max(10_000, "Página inválida.")),
});
/** Entrada crua (parâmetros da URL): tudo opcional, números podem vir como texto. */
export type ListFiltersInput = { q?: string; categoryId?: number | string; status?: string; page?: number | string };

export const EVENT_TYPES = ["CRIADO", "EDITADO", "SENHA_DEFINIDA", "SENHA_ALTERADA", "SENHA_APAGADA", "CONSULTADO", "SENHA_REVELADA", "SENHA_COPIADA", "ARQUIVADO", "REATIVADO", "ACESSO_NEGADO"] as const;

export const historyFiltersSchema = z.object({
  accessId: optionalId,
  type: z.preprocess((v) => (v === "" ? undefined : v), z.enum(EVENT_TYPES, { error: "Tipo de evento inválido." }).optional()),
  /** Id do último evento da página anterior (paginação por cursor: o histórico só cresce). */
  cursor: optionalId,
});
export type HistoryFiltersInput = { accessId?: number | string; type?: string; cursor?: number | string };
