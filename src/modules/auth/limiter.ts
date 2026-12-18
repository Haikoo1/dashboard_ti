// Um só freio de tentativas de senha para o login e para a confirmação do cofre: errar numa das
// telas conta na outra. Vive na memória de cada instância (na Vercel, o Firewall completa).
import { attemptLimiter } from "./domain/login";

export const passwordLimiter = attemptLimiter();
