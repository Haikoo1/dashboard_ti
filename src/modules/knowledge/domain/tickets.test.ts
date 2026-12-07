import { describe, expect, it } from "vitest";
import { buildSolutionDraft, parseTicketList } from "./tickets";

describe("parseTicketList", () => {
  it("normaliza, separa por vírgula, espaço ou ponto e vírgula e tira repetidos", () => {
    expect(parseTicketList("pr-2026-0001, PR-2026-0002;PR-2026-0001  pr-2026-12345")).toEqual({
      numbers: ["PR-2026-0001", "PR-2026-0002", "PR-2026-12345"],
      invalid: [],
    });
  });

  it("separa o que não tem formato de PR", () => {
    expect(parseTicketList("PR-2026-0001, 2026-0002, abc")).toEqual({ numbers: ["PR-2026-0001"], invalid: ["2026-0002", "abc"] });
  });

  it("aceita vazio e indefinido", () => {
    expect(parseTicketList("")).toEqual({ numbers: [], invalid: [] });
    expect(parseTicketList(undefined)).toEqual({ numbers: [], invalid: [] });
  });
});

describe("buildSolutionDraft", () => {
  const source = {
    number: "PR-2026-0051",
    title: "Impressora do financeiro   não imprime",
    description: "A impressora\r\nparou de imprimir.",
    solution: "Reiniciado o serviço de spooler.\nFila limpa.",
    closedOn: "03/12/2026",
  };

  it("monta título, resumo e as seções Problema, Solução e Origem", () => {
    const draft = buildSolutionDraft(source);
    expect(draft.title).toBe("Como resolver: Impressora do financeiro não imprime");
    expect(draft.summary).toBe("Solução aplicada no PR-2026-0051: Reiniciado o serviço de spooler. Fila limpa.");
    expect(draft.content).toBe(
      [
        "## Problema",
        "",
        "A impressora\nparou de imprimir.",
        "",
        "## Solução",
        "",
        "Reiniciado o serviço de spooler.\nFila limpa.",
        "",
        "## Origem",
        "",
        "Baseado no PR-2026-0051, concluído em 03/12/2026. Revise o texto e generalize antes de publicar.",
      ].join("\n"),
    );
  });

  it("respeita os limites de título e resumo", () => {
    const draft = buildSolutionDraft({ ...source, title: "x".repeat(400), solution: "y".repeat(900) });
    expect(draft.title.length).toBeLessThanOrEqual(200);
    expect(draft.summary.length).toBeLessThanOrEqual(500);
  });
});
