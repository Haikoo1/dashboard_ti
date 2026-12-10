import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // O log de desenvolvimento das Server Functions imprimiria os argumentos (o eco de formulários do
  // cofre, com descrição e observações). Fica desligado para não depender do formato do log.
  logging: { serverFunctions: false },
  // O sistema nunca é exibido dentro de outra página: impede que um site de fora o coloque num quadro
  // invisível e engane quem está usando para clicar em "Mostrar", "Copiar" ou "Arquivar" no cofre.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  // A página inicial do sistema é o Dashboard (redirecionamento temporário,
  // para não ficar gravado no navegador caso a página inicial mude no futuro).
  redirects() {
    return [
      { source: "/", destination: "/dashboard", permanent: false },
      { source: "/configuracoes", destination: "/configuracoes/usuarios", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
