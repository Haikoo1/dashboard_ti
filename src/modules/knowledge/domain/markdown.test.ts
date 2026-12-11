import { describe, expect, it } from "vitest";
import { extractHeadings, inlineText, parseInline, parseMarkdown, safeImageUrl, safeLinkUrl } from "./markdown";

describe("endereços seguros", () => {
  it("recusa caminho que o navegador levaria para outro site", () => {
    for (const bad of ["/\\evil.com", "/\t/evil.com", "/\n/evil.com", "//"]) expect(safeLinkUrl(bad)).toBeNull();
    expect(safeLinkUrl("/base-conhecimento/artigos/x#secao")).toBe("/base-conhecimento/artigos/x#secao");
  });

  it("aceita http, https, mailto e interno; recusa o resto", () => {
    expect(safeLinkUrl("https://exemplo.com/a?b=1")).toBe("https://exemplo.com/a?b=1");
    expect(safeLinkUrl("mailto:ti@empresa.com")).toBe("mailto:ti@empresa.com");
    expect(safeLinkUrl("/prs/PR-2026-0001")).toBe("/prs/PR-2026-0001");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<b>x</b>", "//evil.com", "vbscript:x", "file:///c:/a", "ftp://x", "texto"]) {
      expect(safeLinkUrl(bad)).toBeNull();
    }
    expect(safeImageUrl("https://x.com/a.png")).toBe("https://x.com/a.png");
    expect(safeImageUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBeNull();
    expect(safeImageUrl("/local.png")).toBeNull();
  });
});

describe("texto em linha", () => {
  it("negrito, itálico, código, link e imagem", () => {
    expect(parseInline("a **b** *c* `d` [e](https://x.com) ![f](https://x.com/i.png)")).toEqual([
      { t: "text", v: "a " },
      { t: "strong", c: [{ t: "text", v: "b" }] },
      { t: "text", v: " " },
      { t: "em", c: [{ t: "text", v: "c" }] },
      { t: "text", v: " " },
      { t: "code", v: "d" },
      { t: "text", v: " " },
      { t: "link", href: "https://x.com/", c: [{ t: "text", v: "e" }] },
      { t: "text", v: " " },
      { t: "image", src: "https://x.com/i.png", alt: "f" },
    ]);
  });

  it("HTML e script viram texto, nunca elementos", () => {
    expect(parseInline("<script>alert(1)</script> <img src=x onerror=alert(1)>")).toEqual([{ t: "text", v: "<script>alert(1)</script> <img src=x onerror=alert(1)>" }]);
  });

  it("link com endereço perigoso mostra só o texto; imagem perigosa fica como texto", () => {
    expect(parseInline("[clique](javascript:alert(1))")).toEqual([{ t: "text", v: "clique" }]);
    expect(parseInline("![x](javascript:alert(1))")).toEqual([{ t: "text", v: "![x](javascript:alert(1))" }]);
  });

  it("asteriscos soltos, underscores de nomes e marcadores abertos não formatam", () => {
    expect(inlineText(parseInline("2 * 3 * 4 e meu_arquivo_final e **aberto"))).toBe("2 * 3 * 4 e meu_arquivo_final e **aberto");
    expect(parseInline("a * b")).toEqual([{ t: "text", v: "a * b" }]);
  });

  it("quebra de linha vira br", () => {
    expect(parseInline("a\nb")).toEqual([{ t: "text", v: "a" }, { t: "br" }, { t: "text", v: "b" }]);
  });
});

describe("blocos", () => {
  it("títulos: # vira seção, ids únicos e repetição numerada", () => {
    const blocks = parseMarkdown("# Passos\n\n## Passos\n\n### Detalhe técnico\n\n##### Fundo");
    expect(blocks.map((b) => (b.type === "heading" ? [b.level, b.id] : null))).toEqual([
      [2, "passos"],
      [2, "passos-2"],
      [3, "detalhe-tecnico"],
      [4, "fundo"],
    ]);
    expect(extractHeadings(blocks).map((h) => h.text)).toEqual(["Passos", "Passos", "Detalhe técnico", "Fundo"]);
  });

  it("listas com marcadores e numeradas, com continuação de item", () => {
    expect(parseMarkdown("- a\n- b\n  continua\n\n1. x\n2. y")).toMatchObject([
      { type: "list", ordered: false, items: [[{ t: "text", v: "a" }], [{ t: "text", v: "b" }, { t: "br" }, { t: "text", v: "continua" }]] },
      { type: "list", ordered: true, items: [[{ t: "text", v: "x" }], [{ t: "text", v: "y" }]] },
    ]);
  });

  it("bloco de código preserva o texto, espaços e símbolos exatamente", () => {
    const text = "Stop-Service spooler\n  Remove-Item C:\\x\\* -Force   # **não** formata\n<b>html</b>";
    const [block] = parseMarkdown("```powershell\n" + text + "\n```");
    expect(block).toEqual({ type: "code", lang: "powershell", text });
  });

  it("bloco de código aberto vai até o fim do texto; cerca de 4 crases contém uma de 3", () => {
    expect(parseMarkdown("```\nsem fim\nmais")).toEqual([{ type: "code", lang: null, text: "sem fim\nmais" }]);
    expect(parseMarkdown("````\n```\ndentro\n```\n````")).toEqual([{ type: "code", lang: null, text: "```\ndentro\n```" }]);
  });

  it("citação com blocos dentro", () => {
    expect(parseMarkdown("> **Atenção**\n> texto")).toMatchObject([{ type: "quote", blocks: [{ type: "paragraph" }] }]);
  });

  it("tabela com cabeçalho e linhas completadas", () => {
    const [table] = parseMarkdown("| A | B |\n| --- | --- |\n| 1 | 2 |\n| só |");
    expect(table).toMatchObject({ type: "table" });
    if (table.type !== "table") throw new Error();
    expect(table.header.map(inlineText)).toEqual(["A", "B"]);
    expect(table.rows.map((r) => r.map(inlineText))).toEqual([["1", "2"], ["só", ""]]);
  });

  it("linha horizontal e parágrafos separados por linha em branco", () => {
    expect(parseMarkdown("um\n\n---\n\ndois").map((b) => b.type)).toEqual(["paragraph", "rule", "paragraph"]);
  });

  it("texto vazio e só espaços não geram blocos; CRLF funciona", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("  \n\n")).toEqual([]);
    expect(parseMarkdown("# A\r\n\r\ntexto").map((b) => b.type)).toEqual(["heading", "paragraph"]);
  });
});
