import { describe, expect, it } from "vitest";
import { articleSchema, categorySchema, tagSchema } from "./schemas";
import { normalizeTagName, parseTagList, slugify } from "./slug";
import { applyFormat } from "./toolbar";

describe("slug e tags", () => {
  it("slugify tira acento, símbolos e limita o tamanho", () => {
    expect(slugify("Como trocar o toner da HP M404?")).toBe("como-trocar-o-toner-da-hp-m404");
    expect(slugify("Configuração de Impressão em Rede")).toBe("configuracao-de-impressao-em-rede");
    expect(slugify("???")).toBe("artigo");
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(80);
  });

  it("a tag tem uma forma única", () => {
    expect(normalizeTagName("Wi-Fi")).toBe("wi-fi");
    expect(normalizeTagName("  wi fi ")).toBe("wi-fi");
    expect(normalizeTagName("Impressão")).toBe("impressao");
    expect(normalizeTagName("!!!")).toBe("");
  });

  it("a lista de tags não repete e ignora vazias", () => {
    expect(parseTagList("Wi-Fi, wifi, wi fi,, VPN ;  Impressão")).toEqual([
      { name: "wi-fi", displayName: "Wi-Fi" },
      { name: "wifi", displayName: "wifi" },
      { name: "vpn", displayName: "VPN" },
      { name: "impressao", displayName: "Impressão" },
    ]);
    expect(parseTagList(undefined)).toEqual([]);
  });
});

describe("validação do artigo", () => {
  const ok = { title: "Como trocar o toner", summary: "Passo a passo para trocar.", content: "# Passos", typeId: "1", categoryId: "2", visibility: "EQUIPE_TI" };

  it("aceita o essencial e converte tipos", () => {
    expect(articleSchema.parse(ok)).toMatchObject({ typeId: 1, categoryId: 2, keywords: null, tags: [], featured: false, changeNote: null });
    expect(articleSchema.parse({ ...ok, featured: "on", tags: "a, b" })).toMatchObject({ featured: true, tags: [{ name: "a" }, { name: "b" }] });
  });

  it("recusa campos fora da regra, com a mensagem do campo", () => {
    const issue = (v: object) => articleSchema.safeParse({ ...ok, ...v }).error?.issues[0];
    expect(issue({ title: "abc" })?.path[0]).toBe("title");
    expect(issue({ summary: "curto" })?.path[0]).toBe("summary");
    expect(issue({ content: "   " })?.path[0]).toBe("content");
    expect(issue({ categoryId: "" })?.path[0]).toBe("categoryId");
    expect(issue({ visibility: "PUBLICO" })?.path[0]).toBe("visibility");
    expect(issue({ tags: Array.from({ length: 16 }, (_, i) => `t${i}`).join(",") })?.path[0]).toBe("tags");
    expect(issue({ tags: "x".repeat(41) })?.path[0]).toBe("tags");
  });

  it("categoria e tag", () => {
    expect(categorySchema.parse({ name: "Redes", sortOrder: "", active: "on" })).toMatchObject({ sortOrder: 0, active: true, description: null });
    expect(categorySchema.safeParse({ name: "R" }).success).toBe(false);
    expect(tagSchema.safeParse({ displayName: "" }).success).toBe(false);
  });
});

describe("barra de formatação", () => {
  it("negrito envolve a seleção ou insere texto de exemplo", () => {
    expect(applyFormat("abc def", 4, 7, "bold")).toEqual({ value: "abc **def**", start: 6, end: 9 });
    expect(applyFormat("", 0, 0, "bold").value).toBe("**texto em negrito**");
  });

  it("listas e citação prefixam cada linha tocada", () => {
    expect(applyFormat("a\nb\nc", 0, 3, "list").value).toBe("- a\n- b\nc");
    expect(applyFormat("a\nb", 0, 3, "numbered").value).toBe("1. a\n2. b");
    expect(applyFormat("x", 0, 1, "quote").value).toBe("> x");
    expect(applyFormat("um\ndois", 5, 5, "heading").value).toBe("um\n## dois");
  });

  it("bloco de código e link deixam a seleção no lugar de editar", () => {
    const code = applyFormat("antes", 5, 5, "codeblock");
    expect(code.value).toBe("antes\n```\ncomando ou código\n```\n");
    expect(code.value.slice(code.start, code.end)).toBe("comando ou código");
    const link = applyFormat("ver docs", 4, 8, "link");
    expect(link.value).toBe("ver [docs](https://)");
    expect(link.value.slice(link.start, link.end)).toBe("https://");
  });

  it("tabela entra em linha própria", () => {
    expect(applyFormat("texto", 5, 5, "table").value).toBe("texto\n\n| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor 1 | Valor 2 |\n");
  });
});
