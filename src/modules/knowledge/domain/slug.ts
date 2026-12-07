// Endereço (slug) dos artigos e nomes das tags.
import { normalizeText } from "@/lib/search-text";

export const MAX_TAGS = 15;
export const TAG_MAX_LENGTH = 40;

/** Endereço legível do artigo: "Como trocar o toner" vira "como-trocar-o-toner". */
export function slugify(title: string): string {
  const slug = normalizeText(title)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || "artigo";
}

/** Forma única da tag: "Wi-Fi", "wi fi" e "WI-FI" viram "wi-fi". */
export function normalizeTagName(raw: string): string {
  return normalizeText(raw)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type ParsedTag = { name: string; displayName: string };

/** Tags digitadas separadas por vírgula, sem repetição (mesmo nome normalizado). */
export function parseTagList(text: string | null | undefined): ParsedTag[] {
  const seen = new Map<string, ParsedTag>();
  for (const part of (text ?? "").split(/[,;\n]/)) {
    const displayName = part.trim().replace(/\s+/g, " ");
    if (!displayName) continue;
    const name = normalizeTagName(displayName);
    if (name && !seen.has(name)) seen.set(name, { name, displayName });
  }
  return [...seen.values()];
}
