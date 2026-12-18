// O dono do sistema. O login é um só, então existe uma única linha de `usuarios` que assina o que
// quem entrou faz: o administrador ativo. As outras linhas ficam só como histórico.
import { Prisma, type PrismaClient, type User } from "@/generated/prisma/client";

/** E-mail fixo da linha criada sozinha: sendo único no banco, impede que se criem duas. */
export const OWNER_EMAIL = "dono@sistema.local";

export const NO_OWNER_MESSAGE = "Não foi possível identificar a sua conta. Recarregue a página.";

/**
 * O administrador ativo mais antigo (mais de um não pode trancar o dono para fora). Não havendo
 * nenhum, cria a conta do dono com o nome do login, ou devolve a validade à que já existia. Quem
 * chega aqui já passou pelo login, que é de uma pessoa só; os outros usuários não são tocados.
 */
export async function getOwner(db: PrismaClient, name: string): Promise<User | null> {
  const admin = await db.user.findFirst({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  if (admin) return admin;
  try {
    return await db.user.upsert({
      where: { email: OWNER_EMAIL },
      create: { name, email: OWNER_EMAIL, role: "ADMIN" },
      update: { role: "ADMIN", active: true },
    });
  } catch (e) {
    // Outro pedido criou ao mesmo tempo.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return db.user.findUnique({ where: { email: OWNER_EMAIL } });
    }
    throw e;
  }
}
