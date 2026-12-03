import { describe, expect, it } from "vitest";
import { zonedWallClock } from "@/lib/time-zone";
import { exportHref } from "../domain/export-links";
import { pdfText } from "./pdf";
import { safeFileName, toHours } from "./report";

describe("exportação: utilidades", () => {
  it("endereço de exportação mantém os filtros e tira a página", () => {
    expect(exportHref("listagem", "xlsx", "?status=encerrados&pagina=3&busca=vpn")).toBe(
      "/historico/exportar/listagem?status=encerrados&busca=vpn&formato=xlsx",
    );
    expect(exportHref("pr", "pdf", "numero=PR-2026-0001")).toBe("/historico/exportar/pr?numero=PR-2026-0001&formato=pdf");
  });

  it("nome de arquivo seguro, com a data de Brasília", () => {
    // 03/12/2026 01:00 UTC = 02/12/2026 22:00 em Brasília.
    expect(safeFileName("Histórico PR-2026-0001", new Date("2026-12-03T01:00:00Z"))).toBe("historico-pr-2026-0001-2026-12-02");
    expect(safeFileName("///", new Date("2026-12-03T15:00:00Z"))).toBe("relatorio-2026-12-03");
  });

  it("minutos em horas com uma casa", () => {
    expect(toHours(90)).toBe(1.5);
    expect(toHours(100)).toBe(1.7);
    expect(toHours(null)).toBeNull();
  });

  it("horário de Brasília para o Excel (campos UTC = hora local)", () => {
    const wall = zonedWallClock(new Date("2026-03-10T12:30:00Z"));
    expect([wall.getUTCHours(), wall.getUTCMinutes()]).toEqual([9, 30]);
  });

  it("texto do PDF: acentos mantidos; símbolos fora da fonte substituídos", () => {
    expect(pdfText("Ação → solução ≥ 2 ✓ “ok” — fim")).toBe("Ação -> solução >= 2 v “ok” — fim");
    expect(pdfText("emoji 😀")).toBe("emoji ?");
  });
});
