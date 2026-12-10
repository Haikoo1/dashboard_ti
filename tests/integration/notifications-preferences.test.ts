// Preferências: ligar e desligar cada tipo de aviso. Desligar esconde, não apaga.
// Roda contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { NotificationKind } from "@/generated/prisma/client";
import { countUnread, listNotifications, markAllRead } from "@/modules/notifications/inbox";
import { mutedKinds, setKindEnabled } from "@/modules/notifications/preferences";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

let seq = 0;
const add = (kind: NotificationKind, data: { readAt?: Date; resolvedAt?: Date } = {}) => {
  seq += 1;
  return db.notification.create({
    data: { kind, key: `${kind}:${seq}`, title: `Aviso ${seq}`, detail: "Detalhe", href: "/toners", createdAt: mar(1, 12), ...data },
  });
};
const openIds = async () => (await listNotifications(db, { view: "abertas", page: 1 })).items.map((n) => n.id).sort((a, b) => a - b);

describe("preferências", () => {
  it("por padrão todos os tipos estão ligados", async () => {
    expect(await mutedKinds(db)).toEqual([]);
  });

  it("tipo desligado some do contador e das abertas", async () => {
    await add("TONER_BAIXO");
    const pr = await add("PR_ATRASADO");
    expect(await setKindEnabled(db, "TONER_BAIXO", false)).toBe(true);
    expect(await mutedKinds(db)).toEqual(["TONER_BAIXO"]);
    expect(await countUnread(db)).toBe(1);
    expect(await openIds()).toEqual([pr.id]);
  });

  it("o histórico continua completo", async () => {
    const old = await add("TONER_BAIXO", { resolvedAt: mar(2, 12) });
    await setKindEnabled(db, "TONER_BAIXO", false);
    expect((await listNotifications(db, { view: "historico", page: 1 })).items.map((n) => n.id)).toEqual([old.id]);
  });

  it("religar traz de volta como estava", async () => {
    const unread = await add("TONER_BAIXO");
    const read = await add("TONER_BAIXO", { readAt: mar(2, 12) });
    await setKindEnabled(db, "TONER_BAIXO", false);
    await setKindEnabled(db, "TONER_BAIXO", true);
    expect(await mutedKinds(db)).toEqual([]);
    expect(await countUnread(db)).toBe(1);
    expect(await openIds()).toEqual([unread.id, read.id]);
  });

  it("marcar todas não mexe no que está escondido", async () => {
    const hidden = await add("TONER_BAIXO");
    await add("PR_ATRASADO");
    await setKindEnabled(db, "TONER_BAIXO", false);
    await markAllRead(db, mar(3, 12));
    expect((await db.notification.findUniqueOrThrow({ where: { id: hidden.id } })).readAt).toBeNull();
    expect(await countUnread(db)).toBe(0);
  });

  it("repetir o mesmo comando não dá erro", async () => {
    await setKindEnabled(db, "PR_ATRASADO", false);
    await setKindEnabled(db, "PR_ATRASADO", false);
    expect(await mutedKinds(db)).toEqual(["PR_ATRASADO"]);
    await setKindEnabled(db, "PR_ATRASADO", true);
    await setKindEnabled(db, "PR_ATRASADO", true);
    expect(await mutedKinds(db)).toEqual([]);
  });

  it("recusa tipo ou valor que não existe", async () => {
    expect(await setKindEnabled(db, "OUTRO", false)).toBe(false);
    expect(await setKindEnabled(db, undefined, false)).toBe(false);
    expect(await setKindEnabled(db, "PR_ATRASADO", "false")).toBe(false);
    expect(await mutedKinds(db)).toEqual([]);
  });
});
