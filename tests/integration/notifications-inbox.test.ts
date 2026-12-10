// Caixa de notificações: o contador, as duas listas (abertas e histórico) e marcar como lida.
// Roda contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { countUnread, listNotifications, markAllRead, markRead, NOTIFICATIONS_PAGE_SIZE } from "@/modules/notifications/inbox";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

let seq = 0;
const add = async (data: { createdAt?: Date; readAt?: Date; resolvedAt?: Date } = {}) => {
  seq += 1;
  return db.notification.create({
    data: { kind: "TONER_BAIXO", key: `TONER_BAIXO:${seq}`, title: `Aviso ${seq}`, detail: "Saldo 1, mínimo 3", href: `/toners/modelos/${seq}`, createdAt: mar(1, 12), ...data },
  });
};

describe("contador", () => {
  it("conta só o que está aberto e não foi lido", async () => {
    await add();
    await add();
    await add({ readAt: mar(2, 12) });
    await add({ resolvedAt: mar(2, 12) });
    expect(await countUnread(db)).toBe(2);
  });
});

describe("listas", () => {
  it("abertas: não lidas primeiro, depois as mais novas", async () => {
    const readNew = await add({ createdAt: mar(5, 12), readAt: mar(6, 12) });
    const unreadOld = await add({ createdAt: mar(1, 12) });
    const unreadNew = await add({ createdAt: mar(4, 12) });
    await add({ resolvedAt: mar(6, 12) });
    const page = await listNotifications(db, { view: "abertas", page: 1 });
    expect(page.items.map((n) => n.id)).toEqual([unreadNew.id, unreadOld.id, readNew.id]);
    expect(page.total).toBe(3);
  });

  it("histórico: só as encerradas, da mais recente para a mais antiga", async () => {
    const first = await add({ resolvedAt: mar(2, 12) });
    const second = await add({ resolvedAt: mar(9, 12) });
    await add();
    const page = await listNotifications(db, { view: "historico", page: 1 });
    expect(page.items.map((n) => n.id)).toEqual([second.id, first.id]);
  });

  it("pagina e ajusta uma página que não existe", async () => {
    for (let i = 0; i < NOTIFICATIONS_PAGE_SIZE + 1; i++) await add();
    const second = await listNotifications(db, { view: "abertas", page: 2 });
    expect(second.items).toHaveLength(1);
    expect(second.pageCount).toBe(2);
    expect((await listNotifications(db, { view: "abertas", page: 99 })).page).toBe(2);
    expect((await listNotifications(db, { view: "abertas", page: -3 })).page).toBe(1);
  });

  it("sem nada, uma página vazia", async () => {
    expect(await listNotifications(db, { view: "abertas", page: 1 })).toMatchObject({ items: [], total: 0, page: 1, pageCount: 1 });
  });
});

describe("marcar como lida", () => {
  it("marca só a escolhida e não troca a data de quem já foi lida", async () => {
    const a = await add();
    const b = await add();
    await markRead(db, a.id, mar(3, 12));
    await markRead(db, a.id, mar(8, 12));
    expect((await db.notification.findUniqueOrThrow({ where: { id: a.id } })).readAt).toEqual(mar(3, 12));
    expect((await db.notification.findUniqueOrThrow({ where: { id: b.id } })).readAt).toBeNull();
  });

  it("número inexistente ou inválido não faz nada", async () => {
    await add();
    for (const id of [999_999, 0, -1, 1.5, Number.NaN, 3_000_000_000, "1" as unknown as number]) {
      await expect(markRead(db, id)).resolves.toBeUndefined();
    }
    expect(await countUnread(db)).toBe(1);
  });

  it("marcar todas zera o contador e preserva as datas antigas", async () => {
    await add();
    await add();
    const old = await add({ readAt: mar(2, 12) });
    await markAllRead(db, mar(7, 12));
    expect(await countUnread(db)).toBe(0);
    expect((await db.notification.findUniqueOrThrow({ where: { id: old.id } })).readAt).toEqual(mar(2, 12));
  });
});
