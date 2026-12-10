import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";


const CRYPTO_PATHS = ["**/crypto", "**/crypto.*", "**/crypto/**", "./crypto", "../crypto", "./crypto.*"];
const VAULT_CONTEXT_ONLY = {
  group: CRYPTO_PATHS,
  importNames: ["issueVaultContext"],
  message: "issueVaultContext é exclusivo de domain/identity-trust.ts: o contexto do cofre só nasce da trava de identidade.",
};
const CRYPTO_ONLY_IN_SERVICE = {
  group: CRYPTO_PATHS,
  message: "A criptografia do cofre só pode ser importada por src/modules/access/service/**. Telas, ações e consultas nunca cifram nem decifram.",
};
const INTERNAL_STORE_ONLY = {
  group: ["**/secret-store", "**/secret-store.*", "./internal/secret-store", "./secret-store", "../internal/secret-store"],
  message: "internal/secret-store grava senha sem conferir permissão: só secret-service.ts e access-service.ts podem importá-lo.",
};
const DYNAMIC_CRYPTO = {
  selector: "ImportExpression[source.value=/crypto([.][cm]?[jt]sx?)?$/]",
  message: "Importar crypto dinamicamente não é permitido fora do service do cofre.",
};
const DYNAMIC_NON_LITERAL = {
  selector: "ImportExpression[source.type!='Literal']",
  message: "Importação dinâmica com caminho calculado não é permitida aqui: não dá para conferir o que é importado.",
};
const REEXPORT_NAMED = {
  selector: "ExportNamedDeclaration[source.value=/crypto|secret-store/]",
  message: "Não reexporte a criptografia nem o secret-store: o reexport contornaria a regra de importação.",
};
const REEXPORT_ALL = {
  selector: "ExportAllDeclaration[source.value=/crypto|secret-store/]",
  message: "Não reexporte a criptografia nem o secret-store: o reexport contornaria a regra de importação.",
};
// A coluna da senha cifrada e a tabela dela só podem ser tocadas onde se cifra e decifra. Além deste lint
// há a barreira estrutural: o cliente Prisma omite `accessSecret.encrypted` por padrão (src/lib/db.ts).
const ENCRYPTED_MESSAGE = "A coluna da senha cifrada (encrypted / senha_cifrada) e a tabela acesso_segredos só podem ser tocadas em src/modules/access/service/ (reveal-service, secret-service, access-service e internal/secret-store).";
const ENCRYPTED_COLUMN = [
  { selector: "Property[key.name='encrypted']", message: ENCRYPTED_MESSAGE },
  { selector: "Property[key.value='encrypted']", message: ENCRYPTED_MESSAGE },
  { selector: "MemberExpression[property.name='encrypted']", message: ENCRYPTED_MESSAGE },
  { selector: "MemberExpression[computed=true][property.value='encrypted']", message: ENCRYPTED_MESSAGE },
  { selector: "Literal[value=/senha_cifrada|acesso_segredos/]", message: ENCRYPTED_MESSAGE },
  { selector: "TemplateElement[value.raw=/senha_cifrada|acesso_segredos/]", message: ENCRYPTED_MESSAGE },
  { selector: "MemberExpression[property.name='accessSecret']", message: "O modelo accessSecret (senha cifrada) só pode ser usado em src/modules/access/service/." },
];
const DYNAMIC_STORE = {
  selector: "ImportExpression[source.value=/secret-store/]",
  message: "internal/secret-store não pode ser importado dinamicamente.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Cofre de acessos (ver src/modules/access/service/internal/secret-store.ts):
  // 1) a criptografia (domain/crypto) só é importada por src/modules/access/service/**; telas,
  //    ações, consultas e o resto do domínio nunca cifram nem decifram ("server-only" não está instalado);
  // 2) issueVaultContext só nasce na trava de identidade (domain/identity-trust.ts);
  // 3) service/internal/secret-store (grava senha SEM conferir permissão) só entra por secret-service.ts
  //    e access-service.ts. Cobre alias, caminho relativo, extensão (.js) e import dinâmico.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [VAULT_CONTEXT_ONLY] }] },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/modules/access/service/**",
      "src/modules/access/domain/identity-trust.ts",
      "src/modules/access/domain/crypto.ts",
      "src/lib/db.ts",
      "src/generated/**",
      "src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: [CRYPTO_ONLY_IN_SERVICE, INTERNAL_STORE_ONLY] }],
      "no-restricted-syntax": ["error", DYNAMIC_CRYPTO, DYNAMIC_STORE, DYNAMIC_NON_LITERAL, ...ENCRYPTED_COLUMN],
    },
  },
  {
    files: ["src/modules/access/service/**/*.ts"],
    ignores: [
      "src/modules/access/service/secret-service.ts",
      "src/modules/access/service/access-service.ts",
      "src/modules/access/service/reveal-service.ts",
      "src/modules/access/service/internal/**",
      "src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: [VAULT_CONTEXT_ONLY, INTERNAL_STORE_ONLY] }],
      "no-restricted-syntax": ["error", DYNAMIC_STORE, DYNAMIC_NON_LITERAL, REEXPORT_NAMED, REEXPORT_ALL, ...ENCRYPTED_COLUMN.filter((c) => !c.selector.includes("accessSecret"))],
    },
  },
  // integrity.ts (db:check) só confere o FORMATO do cifrado em SQL, dentro do banco: pode citar a tabela e a
  // coluna como texto. Esta isenção vale para o arquivo todo: quem trava o que ele pode consultar é o teste
  // tests/integration/access-demo.test.ts (só as três consultas de formato, id da chave e acesso_id). Continua
  // sem poder usar .encrypted nem importar o store; o valor também não sai pelo cliente (omit em src/lib/db.ts).
  {
    files: ["src/modules/access/service/integrity.ts"],
    rules: {
      "no-restricted-syntax": ["error", DYNAMIC_STORE, DYNAMIC_NON_LITERAL, REEXPORT_NAMED, REEXPORT_ALL, ...ENCRYPTED_COLUMN.filter((c) => !c.selector.startsWith("Literal") && !c.selector.startsWith("TemplateElement") && !c.selector.includes("accessSecret"))],
    },
  },
  // secret-service e access-service gravam a senha (por internal/secret-store) mas não a leem; o
  // reveal-service é o único que lê e decifra. Mesmas regras de import dinâmico e reexport do resto do service.
  {
    files: ["src/modules/access/service/secret-service.ts", "src/modules/access/service/access-service.ts"],
    rules: {
      "no-restricted-syntax": ["error", DYNAMIC_STORE, DYNAMIC_NON_LITERAL, REEXPORT_ALL, ...ENCRYPTED_COLUMN.filter((c) => !c.selector.includes("accessSecret"))],
    },
  },
  {
    files: ["src/modules/access/service/reveal-service.ts"],
    rules: { "no-restricted-syntax": ["error", DYNAMIC_STORE, DYNAMIC_NON_LITERAL, REEXPORT_NAMED, REEXPORT_ALL] },
  },
  {
    files: ["src/modules/access/domain/identity-trust.ts", "src/modules/access/domain/crypto.ts", "src/**/*.test.{ts,tsx}"],
    rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
  },
]);

export default eslintConfig;
