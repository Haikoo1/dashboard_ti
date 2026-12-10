// Uma atualização por requisição: o sino e a página de notificações compartilham o resultado.
import { cache } from "react";
import { db } from "@/lib/db";
import { syncNotifications } from "./service";

export const syncOnce = cache(() => syncNotifications(db));
