// Regras e validação do cadastro de acessos (sem banco). Só dados fictícios.
import { describe, expect, it } from "vitest";
import { CHANGE_FIELDS, DENIAL_BY_ERROR, DENIAL_REASONS, canManageAccessCategories, canUseVault, canViewAccess, canWriteAccess, type Viewer } from "./rules";
import { accessCategorySchema, accessSchema, toHref, urlProblem } from "./schemas";

const admin: Viewer = { id: 1, role: "ADMIN", active: true };
const tech: Viewer = { id: 2, role: "TECNICO", active: true };
const requester: Viewer = { id: 3, role: "SOLICITANTE", active: true };
const inactiveAdmin: Viewer = { id: 4, role: "ADMIN", active: false };

describe("permissões", () => {
  it("solicitante, usuário inativo e ninguém não usam o cofre", () => {
    expect(canUseVault(admin)).toBe(true);
    expect(canUseVault(tech)).toBe(true);
    expect(canUseVault(requester)).toBe(false);
    expect(canUseVault(inactiveAdmin)).toBe(false);
    expect(canUseVault(null)).toBe(false);
  });

  it("leitura: administrador vê tudo; técnico só 'Equipe de TI'", () => {
    expect(canViewAccess(admin, { visibility: "SOMENTE_ADMIN" })).toBe(true);
    expect(canViewAccess(tech, { visibility: "EQUIPE_TI" })).toBe(true);
    expect(canViewAccess(tech, { visibility: "SOMENTE_ADMIN" })).toBe(false);
    expect(canViewAccess(requester, { visibility: "EQUIPE_TI" })).toBe(false);
    expect(canViewAccess(inactiveAdmin, { visibility: "EQUIPE_TI" })).toBe(false);
    expect(canViewAccess(null, { visibility: "EQUIPE_TI" })).toBe(false);
  });

  it("escrita e categorias: só o administrador ativo (decisão D2 em aberto: técnico ainda não escreve)", () => {
    for (const access of [null, { visibility: "EQUIPE_TI" as const }, { visibility: "SOMENTE_ADMIN" as const }]) {
      expect(canWriteAccess(admin, access)).toBe(true);
      expect(canWriteAccess(tech, access)).toBe(false);
      expect(canWriteAccess(requester, access)).toBe(false);
      expect(canWriteAccess(inactiveAdmin, access)).toBe(false);
      expect(canWriteAccess(null, access)).toBe(false);
    }
    expect(canManageAccessCategories(admin)).toBe(true);
    expect(canManageAccessCategories(tech)).toBe(false);
    expect(canManageAccessCategories(null)).toBe(false);
  });
});

describe("auditoria", () => {
  it("os nomes de campo e os motivos de negado são os mesmos que o banco aceita", () => {
    expect(Object.values(CHANGE_FIELDS).sort()).toEqual(["categoria", "descricao", "nome", "observacoes", "url", "usuario", "visibilidade"]);
    expect([...DENIAL_REASONS].sort()).toEqual(["ACESSO_INEXISTENTE", "COFRE_FECHADO", "DADOS_INVALIDOS", "LIMITE_EXCEDIDO", "SEM_PERMISSAO", "USUARIO_INVALIDO"]);
    for (const reason of Object.values(DENIAL_BY_ERROR)) expect(DENIAL_REASONS).toContain(reason);
  });

  it("erro de digitação não vira tentativa negada", () => {
    expect(DENIAL_BY_ERROR.DADOS_INVALIDOS).toBeUndefined();
    expect(DENIAL_BY_ERROR.DUPLICADO).toBeUndefined();
    expect(DENIAL_BY_ERROR.CONFLITO).toBeUndefined();
  });
});

describe("endereço", () => {
  it.each(["https://roteador.local", "http://192.168.0.1:8080/admin", "ssh://servidor.local", "192.168.0.1", "servidor:8080", "rdp://10.0.0.5", "SFTP://arquivos.local/pasta"])("aceita %s", (value) => {
    expect(urlProblem(value)).toBeNull();
  });

  it.each([
    "https://admin:senha123@roteador.local",
    "ssh://root@servidor.local",
    "admin:senha@10.0.0.1",
    "user@host",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<b>x</b>",
    "file:///etc/passwd",
    "gopher://host",
    "https://site com espaço",
    "https:/admin:senha@host", // uma barra só: o navegador lê como https://admin:senha@host/
    "//admin:senha@host", // relativo ao protocolo
    "https:/\\admin:senha@host", // barra invertida
    "https://host\\x",
    "ms-msdt:/id",
    "search-ms:query=x",
    "gopher:host",
    "mailto:a@b.c",
    "tel:123",
    "vbscript:msgbox(1)",
    `https://host${String.fromCharCode(0xa0)}x`, // espaço sem quebra
    `https://${String.fromCharCode(0x202e)}host`, // direção de texto invertida
    `https://${String.fromCharCode(0x200b)}host`, // largura zero
    "https://",
    "https:///caminho",
    "https://host\n/x",
  ])("recusa %s", (value) => {
    expect(urlProblem(value)).not.toBeNull();
  });

  it("usuário e senha embutidos só valem na parte do host: ? e # depois do caminho não contam", () => {
    expect(urlProblem("https://host.local/path@x")).toBeNull();
    expect(urlProblem("https://host.local#@x")).toBeNull();
    expect(urlProblem("https://host.local?x=@y")).toBeNull();
    expect(urlProblem("host.local/@x")).toBeNull();
  });

  it.each([
    "https://admin:senha@host",
    "https:/admin:senha@host",
    "//admin:senha@host",
    "admin:senha@10.0.0.1",
    "https://user%40x@host",
    "host:8080@evil",
  ])("credencial embutida em %s é recusada pelo motivo certo", (value) => {
    expect(urlProblem(value)).toMatch(/usuário nem senha|Endereço inválido|esquema/);
  });

  it("credencial no endereço: a mensagem manda usar os campos próprios", () => {
    expect(urlProblem("https://admin:senha@host")).toMatch(/usuário nem senha/);
    expect(urlProblem("admin:senha@10.0.0.1")).toMatch(/usuário nem senha/);
  });

  it.each([
    "search-ms:1?query=x&crumb=location:%5C%5Cevil%5Cshare",
    "ms-msdt:1/id",
    "ms-officecmd:1",
    "intent:1#Intent;end",
    "steam:1/run/123",
    "view-source:1",
  ])("%s passa como host:porta, mas toHref o transforma em http:// (nunca vira esquema)", (value) => {
    const href = toHref(value);
    expect(href).toBe(`http://${value}`);
    expect(new URL(href!).protocol).toBe("http:");
  });

  it.each(["javascript:1", "tel:123", "mailto:1", "data:1", "file:1"])("%s é recusado mesmo parecendo host:porta", (value) => {
    expect(urlProblem(value)).not.toBeNull();
    expect(toHref(value)).toBeNull();
  });

  it("toHref: mantém endereço com esquema permitido, prefixa host e recusa o resto", () => {
    expect(toHref("https://roteador.local/admin")).toBe("https://roteador.local/admin");
    expect(toHref("192.168.0.1:8080")).toBe("http://192.168.0.1:8080");
    expect(toHref("servidor.local")).toBe("http://servidor.local");
    expect(toHref("ssh://servidor.local")).toBe("ssh://servidor.local");
    expect(toHref("https://admin:x@host")).toBeNull();
    expect(toHref("gopher://host")).toBeNull();
  });

  it("caracteres invisíveis fora da lista antiga também são recusados", () => {
    for (const code of [0x3164, 0x115f, 0x2800, 0x34f, 0xfe0f, 0x1d173, 0xa0, 0x202e, 0x200b]) {
      expect(urlProblem(`https://h${String.fromCodePoint(code)}x`)).toMatch(/invisíveis/);
    }
  });
});

describe("cadastro", () => {
  const base = { name: "Painel do roteador", categoryId: "3" };

  it("normaliza: apara texto, vazio vira nulo, categoria vira número, visibilidade padrão", () => {
    const data = accessSchema.parse({ ...base, name: "  Painel  ", url: "  ", username: "", description: " x ", notes: "a\r\nb", visibility: undefined });
    expect(data).toEqual({ name: "Painel", url: null, username: null, description: "x", notes: "a\nb", categoryId: 3, visibility: "EQUIPE_TI" });
  });

  it("recusa nome curto, categoria ausente, visibilidade desconhecida e limites", () => {
    const message = (v: unknown) => accessSchema.safeParse(v).error?.issues[0]?.message;
    expect(message({ ...base, name: "a" })).toMatch(/ao menos 2/);
    expect(message({ name: "Painel" })).toMatch(/categoria/i);
    expect(message({ ...base, categoryId: "0" })).toMatch(/categoria/i);
    expect(message({ ...base, visibility: "TODOS" })).toMatch(/quem pode ler/);
    expect(message({ ...base, name: "x".repeat(151) })).toMatch(/150/);
    expect(message({ ...base, username: "x".repeat(201) })).toMatch(/200/);
    expect(message({ ...base, description: "x".repeat(501) })).toMatch(/500/);
    expect(message({ ...base, notes: "x".repeat(2001) })).toMatch(/2000/);
    expect(message({ ...base, url: "x".repeat(501) })).toMatch(/500/);
  });

  it("recusa caractere nulo e par de substituição solto", () => {
    expect(accessSchema.safeParse({ ...base, name: "a\u0000b" }).success).toBe(false);
    expect(accessSchema.safeParse({ ...base, notes: "x\ud800" }).success).toBe(false);
  });

  it("recusa senha no endereço", () => {
    expect(accessSchema.safeParse({ ...base, url: "https://admin:x@host" }).error?.issues[0]?.message).toMatch(/usuário nem senha/);
  });

  it("o schema não repassa campos que não conhece (a senha não escapa pelo cadastro)", () => {
    const data = accessSchema.parse({ ...base, secret: "S3nh4-Fict1cia", password: "x", senha: "y" }) as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["categoryId", "description", "name", "notes", "url", "username", "visibility"]);
  });
});

describe("categoria", () => {
  it("normaliza nome, ordem e ativo", () => {
    expect(accessCategorySchema.parse({ name: "  Servidores ", sortOrder: "", active: "on" })).toEqual({ name: "Servidores", description: null, sortOrder: 0, active: true });
    expect(accessCategorySchema.parse({ name: "Rede", sortOrder: "5" })).toMatchObject({ sortOrder: 5, active: false });
  });

  it("recusa nome curto, ordem inválida e descrição longa", () => {
    const message = (v: unknown) => accessCategorySchema.safeParse(v).error?.issues[0]?.message;
    expect(message({ name: "R" })).toMatch(/ao menos 2/);
    expect(message({ name: "Rede", sortOrder: "-1" })).toMatch(/negativa/);
    expect(message({ name: "Rede", sortOrder: "1.5" })).toMatch(/inteiro/);
    expect(message({ name: "Rede", sortOrder: "abc" })).toMatch(/número/);
    expect(message({ name: "Rede", description: "x".repeat(301) })).toMatch(/300/);
  });
});

describe("endereço com segredo em parâmetro", () => {
  it.each([
    "https://painel.exemplo.local/entrar?token=abc123",
    "https://painel.exemplo.local/?user=a&password=abc",
    "https://painel.exemplo.local/?Senha=abc",
    "painel.exemplo.local:8080/x?api_key=abc",
    "https://painel.exemplo.local/#access_token=abc",
    "https://painel.exemplo.local/#/rota?pwd=abc",
    "https://painel.exemplo.local/?client-secret=abc",
    "https://painel.exemplo.local/?%74oken=abc",
    "https://painel.exemplo.local/?a=1;key=abc",
    "https://conta.exemplo.local/arquivo?sig=abc",
    "https://conta.exemplo.local/arquivo?X-Amz-Signature=abc",
    "https://git.exemplo.local/?private_token=abc",
    "https://painel.exemplo.local/?jwt=abc",
    "https://painel.exemplo.local/?user[password]=abc",
    "https://painel.exemplo.local/?token[]=abc",
    "https://painel.exemplo.local/pagina;password=abc",
  ])("recusa %s sem repetir o valor", (value) => {
    const problem = urlProblem(value);
    expect(problem).toContain("senha nem token");
    expect(problem).not.toContain("abc");
    expect(toHref(value)).toBeNull();
  });

  it.each([
    "https://painel.exemplo.local/?token=",
    "https://painel.exemplo.local/?page=2&sort=name",
    "https://painel.exemplo.local/tokens/lista",
    "https://painel.exemplo.local/?keyboard=abnt",
    "https://painel.exemplo.local/?author=ana",
    "https://painel.exemplo.local/pagina;v=2",
    "https://painel.exemplo.local/?filtro[nome]=ana",
    "https://painel.exemplo.local/#secao",
    "https://painel.exemplo.local/?q=%E0%A4%A",
  ])("aceita %s", (value) => {
    expect(urlProblem(value)).toBeNull();
  });
});
