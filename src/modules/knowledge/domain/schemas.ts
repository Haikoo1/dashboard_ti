// Validação do cadastro de artigos e da taxonomia (categorias, tipos e tags).
// Campo opcional vazio é gravado como nulo.
import { z } from "zod";
import { optionalText, requiredId, type FormInput } from "@/modules/printers/domain/schemas";
import { VISIBILITIES } from "./rules";
import { MAX_EQUIPMENT_LINKS, parseIdList } from "./equipment";
import { MAX_TICKET_LINKS, parseTicketList } from "./tickets";
import { MAX_TAGS, TAG_MAX_LENGTH, parseTagList } from "./slug";

export const MAX_CONTENT = 100_000;

const idListField = z
  .string()
  .optional()
  .transform((text) => parseIdList(text))
  .refine((r) => !r.invalid, "Vínculo de equipamento inválido.")
  .refine((r) => r.ids.length <= MAX_EQUIPMENT_LINKS, `Use no máximo ${MAX_EQUIPMENT_LINKS} itens por grupo de equipamentos.`)
  .transform((r) => r.ids);

const tagsField = z
  .string()
  .optional()
  .transform((text) => parseTagList(text))
  .refine((tags) => tags.length <= MAX_TAGS, `Use no máximo ${MAX_TAGS} tags.`)
  .refine((tags) => tags.every((t) => t.displayName.length <= TAG_MAX_LENGTH), `Cada tag pode ter no máximo ${TAG_MAX_LENGTH} caracteres.`);

export const articleSchema = z.object({
  title: z.string({ error: "Informe o título." }).trim().min(5, "Informe o título (ao menos 5 caracteres).").max(200, "Use no máximo 200 caracteres."),
  summary: z.string({ error: "Informe o resumo." }).trim().min(10, "Informe o resumo (ao menos 10 caracteres).").max(500, "Use no máximo 500 caracteres."),
  // O navegador envia quebras de linha como CRLF: guarda-se sempre LF, senão a comparação de versões acusa mudança que não existe.
  content: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n") : v),
    z.string({ error: "Escreva o conteúdo." }).trim().min(1, "Escreva o conteúdo.").max(MAX_CONTENT, `O conteúdo pode ter no máximo ${MAX_CONTENT} caracteres.`),
  ),
  typeId: requiredId("Escolha o tipo de conteúdo."),
  categoryId: requiredId("Escolha a categoria."),
  visibility: z.enum(VISIBILITIES, { error: "Escolha quem pode ler." }),
  keywords: optionalText(300),
  tags: tagsField,
  /** Números de PR relacionados (PR-AAAA-NNNN), separados por vírgula ou espaço. */
  tickets: z
    .string()
    .optional()
    .transform((text) => parseTicketList(text))
    .refine((t) => t.invalid.length === 0, "Há número de PR inválido. Use o formato PR-2026-0001, separados por vírgula.")
    .refine((t) => t.numbers.length <= MAX_TICKET_LINKS, `Use no máximo ${MAX_TICKET_LINKS} PRs.`),
  /** Equipamentos relacionados: ids separados por vírgula (a tela monta a lista). */
  printers: idListField,
  printerModels: idListField,
  tonerModels: idListField,
  manufacturers: idListField,
  /** Artigo criado a partir da solução de um PR: o vínculo nasce com essa origem. */
  fromSolution: z.preprocess((v) => v === true || v === "on" || v === "true" || v === "1", z.boolean()),
  featured: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
  /** Resumo da alteração, guardado na versão (só em artigo que já foi publicado). */
  changeNote: optionalText(300),
});
export type ArticleInput = FormInput<z.input<typeof articleSchema>, "title" | "summary" | "content" | "typeId" | "categoryId" | "visibility">;

const name = (max: number) => z.string({ error: "Informe o nome." }).trim().min(2, "Informe o nome (ao menos 2 caracteres).").max(max, `Use no máximo ${max} caracteres.`);
const sortOrder = z.preprocess((v) => (v === "" || v === undefined || v === null ? 0 : Number(v)), z.number({ error: "A ordem deve ser um número." }).int("A ordem deve ser um número inteiro.").min(0, "A ordem não pode ser negativa.").max(9999, "Ordem alta demais."));
const active = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());

export const categorySchema = z.object({ name: name(80), description: optionalText(300), sortOrder, active });
export type CategoryInput = FormInput<z.input<typeof categorySchema>, "name">;

export const typeSchema = z.object({ name: name(60), sortOrder, active });
export type TypeInput = FormInput<z.input<typeof typeSchema>, "name">;

export const tagSchema = z.object({ displayName: name(TAG_MAX_LENGTH), active });
export type TagInput = FormInput<z.input<typeof tagSchema>, "displayName">;


/** Sugestão de atualização: o texto completo proposto e o motivo (obrigatório para o revisor entender). */
export const suggestionSchema = z.object({
  title: articleSchema.shape.title,
  summary: articleSchema.shape.summary,
  content: articleSchema.shape.content,
  reason: z.string({ error: "Explique o que mudou e por quê." }).trim().min(5, "Explique o que mudou e por quê (ao menos 5 caracteres).").max(300, "Use no máximo 300 caracteres."),
});
export type SuggestionInput = FormInput<z.input<typeof suggestionSchema>, "title" | "summary" | "content" | "reason">;

/** Recusar exige o motivo; aplicar aceita uma observação. */
export const decisionNoteSchema = z.string().trim().max(300, "Use no máximo 300 caracteres.").optional().transform((v) => (v ? v : null));

/** "Foi útil?": o voto e, se quiser, um motivo curto. */
export const ratingSchema = z.object({
  helpful: z.boolean({ error: "Escolha Sim ou Não." }),
  reason: z.string().trim().max(200, "Use no máximo 200 caracteres.").optional().transform((v) => (v ? v : null)),
});
export type RatingInput = { helpful: boolean; reason?: string | null };
