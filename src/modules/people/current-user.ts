// "Usuário atual": o dono do sistema. Quem passou pelo login (ver modules/auth) é ele; não há
// seletor nem cookie de usuário. O nome `getCurrentUser` segue porque é quem assina cada ação.
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { loginConfig } from "@/modules/auth/domain/login";
import { requireLogin } from "@/modules/auth/require-login";
import { getOwner } from "./owner";

export async function getCurrentUser(): Promise<User | null> {
  await requireLogin();
  const config = loginConfig();
  return config.state === "on" ? getOwner(db, config.user) : getOwner(db, "Administrador");
}
