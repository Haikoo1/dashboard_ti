import { describe, expect, it } from "vitest";
import { MAX_DIFF_LINES, diffLines, summarizeDiff } from "./diff";

const kinds = (a: string, b: string) => diffLines(a, b).map((l) => `${l.kind}:${l.text}`);

describe("diffLines", () => {
  it("textos iguais não têm diferença", () => {
    expect(summarizeDiff(diffLines("a\nb", "a\nb"))).toEqual({ added: 0, removed: 0, changed: false });
  });

  it("marca linha trocada como removida e adicionada, mantendo o contexto", () => {
    expect(kinds("a\nb\nc", "a\nB\nc")).toEqual(["same:a", "del:b", "add:B", "same:c"]);
  });

  it("acha inserção e remoção no meio", () => {
    expect(kinds("1\n2\n3\n4", "1\n3\n4\n5")).toEqual(["same:1", "del:2", "same:3", "same:4", "add:5"]);
  });

  it("trata texto novo e texto apagado por inteiro", () => {
    expect(summarizeDiff(diffLines("", "x\ny"))).toMatchObject({ added: 2, removed: 1 });
    expect(kinds("x\ny", "")).toEqual(["del:x", "del:y", "add:"]);
  });

  it("ignora a diferença entre quebras de linha do Windows e do Unix", () => {
    expect(summarizeDiff(diffLines("a\r\nb", "a\nb")).changed).toBe(false);
  });

  it("texto enorme não trava: mostra tudo como removido e adicionado", () => {
    const big = Array.from({ length: MAX_DIFF_LINES + 5 }, (_, i) => `l${i}`).join("\n");
    const result = summarizeDiff(diffLines(`x\n${big}`, `y\n${big}z`));
    expect(result.changed).toBe(true);
  });
});
