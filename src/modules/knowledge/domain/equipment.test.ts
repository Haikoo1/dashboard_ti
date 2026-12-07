import { describe, expect, it } from "vitest";
import { emptyEquipment, equipmentTotal, parseIdList } from "./equipment";

describe("parseIdList", () => {
  it("aceita vírgula, espaço e ponto e vírgula, sem repetir", () => {
    expect(parseIdList("3, 5 7;3")).toEqual({ ids: [3, 5, 7], invalid: false });
  });
  it("aceita vazio e indefinido", () => {
    expect(parseIdList("")).toEqual({ ids: [], invalid: false });
    expect(parseIdList(undefined)).toEqual({ ids: [], invalid: false });
  });
  it("marca como inválido o que não é inteiro positivo", () => {
    expect(parseIdList("1, abc").invalid).toBe(true);
    expect(parseIdList("0").invalid).toBe(true);
    expect(parseIdList("-2").invalid).toBe(true);
    expect(parseIdList("1.5").invalid).toBe(true);
  });
});

describe("equipmentTotal", () => {
  it("soma os quatro grupos", () => {
    expect(equipmentTotal(emptyEquipment())).toBe(0);
    expect(equipmentTotal({ ...emptyEquipment(), printers: [1, 2], manufacturers: [3] })).toBe(3);
  });
});
