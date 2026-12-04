import { describe, expect, it } from "vitest";
import { printerModelSchema, printerSchema, normalizeMac } from "./schemas";

const minimum = { name: "  IMP-FIN-01 ", modelId: "1", sectorId: "2" };
const errorFields = (input: object) => printerSchema.safeParse({ ...minimum, ...input }).error?.issues.map((i) => i.path[0]);

describe("printerSchema", () => {
  it("só identificação, modelo e setor são obrigatórios; vazio vira nulo", () => {
    expect(printerSchema.parse({ ...minimum, serialNumber: "", ipAddress: " ", responsibleId: "", connection: "" })).toEqual({
      name: "IMP-FIN-01",
      modelId: 1,
      sectorId: 2,
      serialNumber: null,
      assetTag: null,
      location: null,
      room: null,
      responsibleId: null,
      ipAddress: null,
      hostname: null,
      macAddress: null,
      connection: null,
      port: null,
      technicalInfo: null,
      notes: null,
    });
  });

  it("série e patrimônio são normalizados em maiúsculas", () => {
    expect(printerSchema.parse({ ...minimum, serialNumber: " abc-12x ", assetTag: "pat 001" })).toMatchObject({
      serialNumber: "ABC-12X",
      assetTag: "PAT 001",
    });
  });

  it("aceita IPv4 e IPv6 e recusa endereço inválido", () => {
    expect(printerSchema.parse({ ...minimum, ipAddress: "192.168.0.10" }).ipAddress).toBe("192.168.0.10");
    expect(printerSchema.parse({ ...minimum, ipAddress: "FE80::1" }).ipAddress).toBe("fe80::1");
    expect(errorFields({ ipAddress: "192.168.0.300" })).toEqual(["ipAddress"]);
  });

  it("hostname: letras, números, hífen e pontos", () => {
    expect(printerSchema.parse({ ...minimum, hostname: "IMP-fin01.empresa.local" }).hostname).toBe("imp-fin01.empresa.local");
    expect(errorFields({ hostname: "imp fin" })).toEqual(["hostname"]);
    expect(errorFields({ hostname: "-imp" })).toEqual(["hostname"]);
  });

  it("MAC inválido é apontado no campo", () => {
    expect(errorFields({ macAddress: "00:11:22:33:44" })).toEqual(["macAddress"]);
  });

  it("campos obrigatórios ausentes", () => {
    expect(printerSchema.safeParse({ name: "", modelId: "", sectorId: "" }).error?.issues.map((i) => i.path[0])).toEqual(["name", "modelId", "sectorId"]);
  });
});

describe("normalizeMac", () => {
  it("aceita os formatos usuais", () => {
    for (const v of ["aa:bb:cc:dd:ee:0f", "AA-BB-CC-DD-EE-0F", "aabb.ccdd.ee0f", "aabbccddee0f"]) {
      expect(normalizeMac(v)).toBe("AA:BB:CC:DD:EE:0F");
    }
  });

  it("recusa separadores misturados e tamanho errado", () => {
    expect(normalizeMac("aa:bb-cc:dd:ee:0f")).toBeNull();
    expect(normalizeMac("aabbccddee")).toBeNull();
  });
});

describe("printerModelSchema", () => {
  it("só fabricante e nome são obrigatórios", () => {
    expect(printerModelSchema.parse({ manufacturerId: "3", name: " LaserJet M404 ", kind: "", technology: "", color: "", features: "" })).toEqual({
      manufacturerId: 3,
      name: "LaserJet M404",
      kind: null,
      technology: null,
      color: null,
      features: null,
    });
  });

  it("colorida: sim, não ou não informado", () => {
    expect(printerModelSchema.parse({ manufacturerId: 1, name: "X", color: "sim" }).color).toBe(true);
    expect(printerModelSchema.parse({ manufacturerId: 1, name: "X", color: "nao" }).color).toBe(false);
  });
});
