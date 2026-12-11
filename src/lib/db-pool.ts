// Limites de conexão com o banco. Na Vercel, cada instância da função abre o próprio conjunto de
// conexões: sem limite, poucas instâncias esgotam o banco online. No computador vale o padrão do driver.
export function poolConfig(connectionString: string, env: Record<string, string | undefined> = process.env) {
  if (!env.VERCEL) return { connectionString };
  return { connectionString, max: 5, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 15_000 };
}
