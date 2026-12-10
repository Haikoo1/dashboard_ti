// Testes do cofre: só valores fictícios e chaves geradas aqui, nunca dados reais.
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VaultError, buildAad, decryptSecret, encryptSecret, issueVaultContext, loadKeyring, type VaultContext, type VaultEnvironment, type VaultKeyring } from "./crypto";

const rawKey = () => randomBytes(32).toString("base64");
const VARS = { real: "ACESSOS_CHAVE", demo: "ACESSOS_CHAVE_DEMO", test: "ACESSOS_CHAVE_TESTE" } as const;
const newRing = (env: VaultEnvironment = "test"): VaultKeyring => loadKeyring(env, { [VARS[env]]: rawKey() });
const ctxOf = (env: VaultEnvironment = "test", ring: VaultKeyring = newRing(env)): VaultContext => issueVaultContext(env, ring);
const SECRET = "Senha-Ficticia #123 ção";
const enc = (text: string, ctx: VaultContext, id = 7, field = "senha") => encryptSecret(text, ctx, id, field);
const dec = (payload: string, ctx: VaultContext, id = 7, field = "senha") => decryptSecret(payload, ctx, id, field);

const code = (fn: () => unknown): string | null => {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof VaultError ? e.code : "OUTRO";
  }
};

afterEach(() => vi.unstubAllEnvs());

describe("carregar as chaves", () => {
  it("aceita 32 bytes em base64 e gera um id estável sem revelar a chave", () => {
    const raw = rawKey();
    const a = loadKeyring("test", { ACESSOS_CHAVE_TESTE: raw });
    const b = loadKeyring("test", { ACESSOS_CHAVE_TESTE: ` ${raw}\n` });
    expect(a.current.id).toBe(b.current.id);
    expect(a.current.id).toMatch(/^[0-9a-f]{8}$/);
    expect(a.previous).toEqual([]);
  });

  it("cada ambiente lê a sua variável", () => {
    const env = { ACESSOS_CHAVE: rawKey(), ACESSOS_CHAVE_DEMO: rawKey() };
    expect(loadKeyring("real", env).current.id).not.toBe(loadKeyring("demo", env).current.id);
    expect(code(() => loadKeyring("test", env))).toBe("CHAVE_AUSENTE");
  });

  it("lê o caminho padrão (process.env)", () => {
    vi.stubEnv("ACESSOS_CHAVE_DEMO", rawKey());
    expect(loadKeyring("demo").current.id).toMatch(/^[0-9a-f]{8}$/);
  });

  it("falha fechado sem chave, vazia ou ausente", () => {
    expect(code(() => loadKeyring("real", {}))).toBe("CHAVE_AUSENTE");
    expect(code(() => loadKeyring("real", { ACESSOS_CHAVE: "   " }))).toBe("CHAVE_AUSENTE");
  });

  it("recusa tamanho errado, texto que não é base64 e formas não canônicas", () => {
    // Bytes fixos: o base64 sempre tem "+" e "/", então a forma base64url é de fato diferente
    // (com bytes aleatórios, ~25% das chaves não têm esses caracteres e o caso viraria válido).
    const k32 = Buffer.alloc(32, 0xfb);
    expect(k32.toString("base64")).toMatch(/[+/]/);
    for (const bad of [
      randomBytes(16).toString("base64"),
      randomBytes(33).toString("base64"),
      "isto não é base64!!",
      "troque_esta_senha",
      k32.toString("base64").replace(/=+$/, ""), // sem padding
      k32.toString("base64url") + "=", // alfabeto base64url
    ]) {
      expect(code(() => loadKeyring("real", { ACESSOS_CHAVE: bad }))).toBe("CHAVE_INVALIDA");
    }
  });

  it("aceita chaves anteriores, tolera vírgula sobrando e recusa uma anterior inválida ou repetida", () => {
    const a = rawKey();
    const b = rawKey();
    expect(loadKeyring("real", { ACESSOS_CHAVE: rawKey(), ACESSOS_CHAVE_ANTERIORES: `${a}, ${b}` }).previous).toHaveLength(2);
    expect(loadKeyring("real", { ACESSOS_CHAVE: rawKey(), ACESSOS_CHAVE_ANTERIORES: `${a},,${b},` }).previous).toHaveLength(2);
    expect(code(() => loadKeyring("real", { ACESSOS_CHAVE: rawKey(), ACESSOS_CHAVE_ANTERIORES: "lixo" }))).toBe("CHAVE_INVALIDA");
    expect(code(() => loadKeyring("real", { ACESSOS_CHAVE: a, ACESSOS_CHAVE_ANTERIORES: a }))).toBe("CHAVE_INVALIDA");
  });

  it("a mensagem de erro nunca contém o valor informado", () => {
    const bad = "valor-secreto-que-nao-e-chave";
    expect(() => loadKeyring("real", { ACESSOS_CHAVE: bad })).toThrow(VaultError);
    expect(() => loadKeyring("real", { ACESSOS_CHAVE: bad })).not.toThrow(bad);
  });
});

describe("contexto do cofre", () => {
  it("cifrar e decifrar exigem um contexto emitido pela trava", () => {
    const fake = { environment: "test", keyring: newRing() } as unknown as VaultContext;
    expect(code(() => enc(SECRET, fake))).toBe("SEGREDO_BLOQUEADO");
    expect(code(() => dec("v1:a:b:c:d", fake))).toBe("SEGREDO_BLOQUEADO");
    expect(code(() => enc(SECRET, undefined as unknown as VaultContext))).toBe("SEGREDO_BLOQUEADO");
  });
});

describe("cifrar e decifrar", () => {
  it("ida e volta, inclusive com acentos, espaços e símbolos", () => {
    const ctx = ctxOf();
    for (const text of [SECRET, "  espaços nas pontas  ", "a", "x".repeat(1000), "emoji 🔑", "🔑".repeat(1000)]) {
      expect(dec(enc(text, ctx), ctx)).toBe(text);
    }
  });

  it("não guarda o texto puro e usa o formato versionado", () => {
    const ctx = ctxOf();
    const payload = enc(SECRET, ctx);
    expect(payload).not.toContain(SECRET);
    const parts = payload.split(":");
    expect(parts).toHaveLength(5);
    expect(parts[0]).toBe("v1");
    expect(parts[1]).toBe(ctx.keyring.current.id);
  });

  it("o mesmo texto gera cifrados diferentes (IV aleatório)", () => {
    const ctx = ctxOf();
    const ivs = new Set(Array.from({ length: 50 }, () => enc(SECRET, ctx).split(":")[2]));
    expect(ivs.size).toBe(50);
  });

  it("valida o texto: vazio, grande demais (em bytes), surrogate isolado e tipo errado", () => {
    const ctx = ctxOf();
    expect(code(() => enc("", ctx))).toBe("DADOS_INVALIDOS");
    expect(code(() => enc("x".repeat(4097), ctx))).toBe("DADOS_INVALIDOS");
    expect(code(() => enc("🔑".repeat(1025), ctx))).toBe("DADOS_INVALIDOS"); // 4100 bytes
    expect(code(() => enc("abc\uD800def", ctx))).toBe("DADOS_INVALIDOS");
    expect(code(() => enc(123 as unknown as string, ctx))).toBe("DADOS_INVALIDOS");
    expect(code(() => enc("   ", ctx))).toBeNull(); // espaços são senha válida
  });
});

describe("adulteração e troca de contexto", () => {
  const flip = (b64: string) => {
    const buf = Buffer.from(b64, "base64url");
    buf[0] ^= 0x01;
    return buf.toString("base64url");
  };

  it("rejeita texto cifrado, IV ou tag alterados", () => {
    const ctx = ctxOf();
    const [v, id, iv, tag, ct] = enc(SECRET, ctx).split(":");
    expect(code(() => dec([v, id, iv, tag, flip(ct)].join(":"), ctx))).toBe("FALHA_DECIFRAR");
    expect(code(() => dec([v, id, flip(iv), tag, ct].join(":"), ctx))).toBe("FALHA_DECIFRAR");
    expect(code(() => dec([v, id, iv, flip(tag), ct].join(":"), ctx))).toBe("FALHA_DECIFRAR");
  });

  it("rejeita o mesmo cifrado em outro registro, outro campo ou outro ambiente (AAD)", () => {
    const ring = newRing();
    const payload = enc(SECRET, ctxOf("test", ring));
    expect(code(() => dec(payload, ctxOf("test", ring), 8))).toBe("FALHA_DECIFRAR");
    expect(code(() => dec(payload, ctxOf("test", ring), 7, "outro"))).toBe("FALHA_DECIFRAR");
    expect(code(() => dec(payload, ctxOf("real", ring)))).toBe("FALHA_DECIFRAR"); // mesma chave, outro ambiente
  });

  it("chave desconhecida tem erro próprio; chave anterior ainda decifra", () => {
    const old = loadKeyring("test", { ACESSOS_CHAVE_TESTE: rawKey() });
    const payload = enc(SECRET, ctxOf("test", old));
    expect(code(() => dec(payload, ctxOf()))).toBe("CHAVE_DESCONHECIDA");
    const rotated: VaultKeyring = { current: newRing().current, previous: [old.current] };
    expect(dec(payload, ctxOf("test", rotated))).toBe(SECRET);
  });

  it("rejeita formatos inválidos, partes não canônicas e payload gigante", () => {
    const ctx = ctxOf();
    const [, id, iv, tag, ct] = enc(SECRET, ctx).split(":");
    const bads = ["", "lixo", "v1:a:b:c", `v2:${id}:${iv}:${tag}:${ct}`, `v1:${id}:${iv}:${tag}:${ct}:extra`, `v1:${id}:curto:${tag}:${ct}`, `v1:${id}:${iv}:curto:${ct}`, `v1:${id}:${iv}:${tag}:${ct}$$`, `v1:${id}:${iv}:${tag}:${"A".repeat(20000)}`];
    for (const bad of bads) expect(code(() => dec(bad, ctx))).toBe("FALHA_DECIFRAR");
    expect(code(() => dec(42 as unknown as string, ctx))).toBe("FALHA_DECIFRAR");
  });

  it("rejeita base64url não canônico (bits finais diferentes) mesmo com o mesmo conteúdo", () => {
    const ctx = ctxOf();
    const payload = enc(SECRET, ctx);
    const [v, id, iv, tag, ct] = payload.split(":");
    expect(dec(payload, ctx)).toBe(SECRET);
    // O IV tem 12 bytes (16 caracteres, sem sobra); a tag tem 16 bytes (22 caracteres, 4 bits de sobra).
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = tag.at(-1)!;
    // Na forma canônica os 4 bits sobrando do último caractere são zero: ligar o menor deles não muda os bytes.
    const altered = tag.slice(0, -1) + alphabet[alphabet.indexOf(last) + 1];
    expect(Buffer.from(altered, "base64url").equals(Buffer.from(tag, "base64url"))).toBe(true); // mesmos bytes
    expect(altered).not.toBe(tag);
    expect(code(() => dec([v, id, iv, altered, ct].join(":"), ctx))).toBe("FALHA_DECIFRAR");
  });

  it("erros não contêm o segredo, o cifrado nem a chave", () => {
    const ctx = ctxOf();
    const payload = enc(SECRET, ctx);
    expect.assertions(4);
    try {
      dec(payload, ctx, 99);
    } catch (e) {
      const text = `${(e as Error).message} ${(e as Error).stack ?? ""} ${JSON.stringify(e)}`;
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain(payload.split(":")[4]);
      expect(text).not.toContain(ctx.keyring.current.bytes.toString("base64"));
      expect((e as VaultError).code).toBe("FALHA_DECIFRAR");
    }
  });
});

describe("dado associado", () => {
  it("vincula ambiente, registro e campo", () => {
    expect(buildAad("real", 7, "senha")).toBe("gestao-ti:real:acesso:7:senha:v1");
    expect(buildAad("test", 7, "senha")).not.toBe(buildAad("demo", 7, "senha"));
  });

  it("recusa identificação inválida", () => {
    for (const [id, field] of [[0, "senha"], [1.5, "senha"], [-1, "senha"], [NaN, "senha"], [Number.MAX_SAFE_INTEGER + 1, "senha"], [1, "Senha"], [1, "a:b"], [1, ""], [1, "x".repeat(31)]] as const) {
      expect(code(() => buildAad("test", id, field))).toBe("DADOS_INVALIDOS");
    }
    expect(code(() => buildAad("outro" as VaultEnvironment, 1, "senha"))).toBe("DADOS_INVALIDOS");
  });
});
