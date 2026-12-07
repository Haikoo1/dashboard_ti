import { describe, expect, it } from "vitest";
import { helpfulPercent, needsAttention, totalVotes } from "./ratings";

describe("indicadores de avaliação", () => {
  it("percentual arredondado e nulo sem votos", () => {
    expect(helpfulPercent({ helpful: 0, notHelpful: 0 })).toBeNull();
    expect(helpfulPercent({ helpful: 2, notHelpful: 1 })).toBe(67);
    expect(totalVotes({ helpful: 2, notHelpful: 1 })).toBe(3);
  });
  it("precisa de atenção só com 3 votos ou mais e menos de 50% úteis", () => {
    expect(needsAttention({ helpful: 0, notHelpful: 2 })).toBe(false);
    expect(needsAttention({ helpful: 1, notHelpful: 2 })).toBe(true);
    expect(needsAttention({ helpful: 2, notHelpful: 2 })).toBe(false);
  });
});
