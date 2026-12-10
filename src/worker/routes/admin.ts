import { Hono } from "hono";
import { z } from "zod";
import type { AppBindings } from "../env";
import {
  categorySchema,
  hoursSchema,
  specialDaysSchema,
  pushSubscriptionSchema,
  importSchema,
  optionGroupSchema,
  orderIdsSchema,
  productSchema,
  settingsSchema,
  statusChangeSchema,
  zonesSchema,
} from "../../shared/schemas";
import { activeStatuses, canMove } from "../../shared/status";
import { normalizePixKey } from "../../shared/pix";
import { normalizeBrazilPhone } from "../../shared/phone";
import { isValidDay, isValidTime } from "../../shared/hours";
import { localClock } from "../../shared/hours";
import { audit, loadHours, loadMenu, loadOrders, loadSettings, loadSpecialDays, loadZones, pixEnabled, saveSettings } from "../data";
import { hit, requireUser } from "../guard";
import { isValidSubscription } from "../push";
import { pushToDevices, vapidKeys } from "../notify";
import { productKey, writeSheet, type ImportRow } from "../../shared/planilha";
import { importMenu, restoreMenuSnapshot, saveMenuSnapshot, snapshotTime } from "../menuImport";
import { randomBytes } from "../crypto";

export const adminRoutes = new Hono<AppBindings>();
adminRoutes.use("*", requireUser);

function startOfLocalDay(now: number, timeZone: string): number {
  const clock = localClock(new Date(now), timeZone);
  const seconds = new Date(now).getSeconds();
  return now - clock.minutes * 60_000 - seconds * 1000 - new Date(now).getMilliseconds();
}

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  return c.req.json().catch(() => null);
}

function idParam(value: string | undefined): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

adminRoutes.get("/pedidos", async (c) => {
  const db = c.env.DB;
  const settings = await loadSettings(db);
  const dayStart = startOfLocalDay(Date.now(), settings.timezone);
  const placeholders = activeStatuses.map((_, index) => `?${index + 2}`).join(",");
  const orders = await loadOrders(db, `created_at >= ?1 OR status IN (${placeholders})`, [dayStart, ...activeStatuses]);
  return c.json(orders);
});

adminRoutes.get("/pedidos/:id", async (c) => {
  const id = idParam(c.req.param("id"));
  if (!id) return c.json({ error: "Pedido não encontrado." }, 404);
  const [order] = await loadOrders(c.env.DB, "id = ?1", [id]);
  if (!order) return c.json({ error: "Pedido não encontrado." }, 404);
  return c.json(order);
});

adminRoutes.post("/pedidos/:id/status", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  const parsed = statusChangeSchema.safeParse(await readJson(c));
  if (!id || !parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  const current = await db.prepare("SELECT status, code FROM orders WHERE id = ?1").bind(id).first<{ status: string; code: string }>();
  if (!current) return c.json({ error: "Pedido não encontrado." }, 404);
  const { status, reason } = parsed.data;
  if (!canMove(current.status as never, status)) return c.json({ error: "Esse pedido não pode ir para esse status." }, 409);
  if (status === "cancelado" && !reason) return c.json({ error: "Informe o motivo do cancelamento." }, 400);
  const now = Date.now();
  await db
    .prepare(
      `UPDATE orders SET status = ?1, updated_at = ?2, cancel_reason = ?3,
       paid_at = CASE WHEN ?1 = 'confirmado' AND status = 'aguardando_pagamento' THEN ?2 ELSE paid_at END
       WHERE id = ?4 AND status = ?5`,
    )
    .bind(status, now, status === "cancelado" ? reason : "", id, current.status)
    .run();
  await audit(db, c.get("user").id, "status_pedido", `#${current.code}: ${current.status} → ${status}${reason ? ` (${reason})` : ""}`);
  const [order] = await loadOrders(db, "id = ?1", [id]);
  return c.json(order);
});

adminRoutes.get("/resumo", async (c) => {
  const db = c.env.DB;
  const settings = await loadSettings(db);
  const dayStart = startOfLocalDay(Date.now(), settings.timezone);
  const [totals, top] = await db.batch([
    db
      .prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS total FROM orders WHERE created_at >= ?1 AND status != 'cancelado'")
      .bind(dayStart),
    db
      .prepare(
        `SELECT i.name, SUM(i.quantity) AS quantity, SUM(i.line_total_cents) AS total FROM order_items i
         JOIN orders o ON o.id = i.order_id WHERE o.created_at >= ?1 AND o.status != 'cancelado'
         GROUP BY i.name ORDER BY quantity DESC LIMIT 5`,
      )
      .bind(dayStart),
  ]);
  const summary = (totals.results[0] ?? { orders: 0, total: 0 }) as { orders: number; total: number };
  return c.json({ orders: summary.orders, totalCents: summary.total, top: top.results });
});

adminRoutes.get("/configuracoes", async (c) => {
  const settings = await loadSettings(c.env.DB);
  return c.json({ ...settings, pixReady: pixEnabled(settings) });
});

adminRoutes.put("/configuracoes", async (c) => {
  const db = c.env.DB;
  const parsed = settingsSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  const changes = parsed.data;
  if (changes.whatsapp !== undefined && changes.whatsapp !== "") {
    const phone = normalizeBrazilPhone(changes.whatsapp);
    if (!phone) return c.json({ error: "WhatsApp da loja inválido. Use DDD + número." }, 400);
    changes.whatsapp = phone;
  }
  if (changes.pixKey !== undefined && changes.pixKey !== "") {
    const current = await loadSettings(db);
    const type = changes.pixKeyType ?? current.pixKeyType;
    const key = normalizePixKey(type, changes.pixKey);
    if (!key) return c.json({ error: "A chave Pix não confere com o tipo escolhido." }, 400);
    changes.pixKey = key;
  }
  if (changes.timezone !== undefined) {
    try {
      new Intl.DateTimeFormat("pt-BR", { timeZone: changes.timezone });
    } catch {
      return c.json({ error: "Fuso horário inválido." }, 400);
    }
  }
  await saveSettings(db, changes);
  await audit(db, c.get("user").id, "configuracoes", Object.keys(changes).join(", "));
  const settings = await loadSettings(db);
  return c.json({ ...settings, pixReady: pixEnabled(settings) });
});

adminRoutes.get("/horarios", async (c) => c.json(await loadHours(c.env.DB)));

adminRoutes.put("/horarios", async (c) => {
  const db = c.env.DB;
  const parsed = hoursSchema.safeParse(await readJson(c));
  if (!parsed.success || parsed.data.some((range) => !isValidTime(range.opens) || !isValidTime(range.closes))) {
    return c.json({ error: "Confira os horários." }, 400);
  }
  if (parsed.data.some((range) => range.opens === range.closes)) {
    return c.json({ error: "Abertura e fechamento não podem ser iguais." }, 400);
  }
  await db.batch([
    db.prepare("DELETE FROM hours"),
    ...parsed.data.map((range) =>
      db.prepare("INSERT INTO hours (weekday, opens, closes) VALUES (?1, ?2, ?3)").bind(range.weekday, range.opens, range.closes),
    ),
  ]);
  await audit(db, c.get("user").id, "horarios");
  return c.json(await loadHours(db));
});

adminRoutes.get("/dias-especiais", async (c) => c.json(await loadSpecialDays(c.env.DB)));

adminRoutes.put("/dias-especiais", async (c) => {
  const db = c.env.DB;
  const parsed = specialDaysSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Confira as datas." }, 400);
  const days = parsed.data;
  if (days.some((day) => !isValidDay(day.day))) return c.json({ error: "Uma das datas não existe." }, 400);
  if (new Set(days.map((day) => day.day)).size !== days.length) return c.json({ error: "Há uma data repetida." }, 400);
  if (days.some((day) => !day.closed && (!isValidTime(day.opens) || !isValidTime(day.closes) || day.opens === day.closes))) {
    return c.json({ error: "Confira o horário especial." }, 400);
  }
  await db.batch([
    db.prepare("DELETE FROM special_days"),
    ...days.map((day) =>
      db
        .prepare("INSERT INTO special_days (day, closed, opens, closes, note) VALUES (?1, ?2, ?3, ?4, ?5)")
        .bind(day.day, day.closed ? 1 : 0, day.closed ? "" : day.opens, day.closed ? "" : day.closes, day.note),
    ),
  ]);
  await audit(db, c.get("user").id, "dias_especiais", `${days.length} datas`);
  return c.json(await loadSpecialDays(db));
});

adminRoutes.get("/avisos", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const keys = await vapidKeys(db);
  const { results } = await db
    .prepare("SELECT endpoint, label, created_at, last_ok_at FROM push_subscriptions WHERE user_id = ?1 ORDER BY created_at")
    .bind(user.id)
    .all<{ endpoint: string; label: string; created_at: number; last_ok_at: number | null }>();
  return c.json({
    publicKey: keys.publicKey,
    devices: results.map((row) => ({ endpoint: row.endpoint, label: row.label, createdAt: row.created_at, lastOkAt: row.last_ok_at })),
  });
});

adminRoutes.post("/avisos", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const parsed = pushSubscriptionSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "O navegador mandou dados de aviso inválidos." }, 400);
  const target = { endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth };
  if (!isValidSubscription(target)) return c.json({ error: "O navegador mandou dados de aviso inválidos." }, 400);
  const count = await db.prepare("SELECT COUNT(*) AS total FROM push_subscriptions WHERE endpoint != ?1").bind(target.endpoint).first<{ total: number }>();
  if ((count?.total ?? 0) >= 20) return c.json({ error: "Limite de 20 aparelhos. Remova um antes." }, 409);
  await db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, session_hash, label, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id,
         session_hash = excluded.session_hash, label = excluded.label`,
    )
    .bind(target.endpoint, target.p256dh, target.auth, user.id, user.tokenHash, parsed.data.label, Date.now())
    .run();
  await audit(db, user.id, "avisos_ligados", parsed.data.label);
  return c.json({ ok: true }, 201);
});

adminRoutes.post("/avisos/remover", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  await db
    .prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id = ?2")
    .bind(parsed.data.endpoint, user.id)
    .run();
  await audit(db, user.id, "avisos_desligados");
  return c.json({ ok: true });
});

adminRoutes.post("/avisos/teste", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  if (!(await hit(db, `aviso-teste:${user.id}`, 10, 600))) return c.json({ error: "Muitos testes seguidos. Espere alguns minutos." }, 429);
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  const result = await pushToDevices(
    db,
    new URL(c.req.url).origin,
    { title: "Aviso de teste", body: "Está funcionando. Pedidos novos vão chegar assim.", url: "/painel", tag: "teste" },
    "endpoint = ?1 AND user_id = ?2",
    [parsed.data.endpoint, user.id],
  );
  if (!result.sent && !result.failed) return c.json({ error: "Este aparelho ainda não está com os avisos ligados." }, 409);
  if (!result.sent) return c.json({ error: "O aviso não saiu. Desligue e ligue os avisos de novo." }, 502);
  return c.json(result);
});

adminRoutes.get("/zonas", async (c) => c.json(await loadZones(c.env.DB)));

adminRoutes.put("/zonas", async (c) => {
  const db = c.env.DB;
  const parsed = zonesSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Confira os bairros e valores." }, 400);
  await db.batch([
    db.prepare("DELETE FROM delivery_zones"),
    ...parsed.data.map((zone, position) =>
      db
        .prepare("INSERT INTO delivery_zones (name, fee_cents, active, position) VALUES (?1, ?2, ?3, ?4)")
        .bind(zone.name, zone.feeCents, zone.active ? 1 : 0, position),
    ),
  ]);
  await audit(db, c.get("user").id, "zonas_entrega", `${parsed.data.length} bairros`);
  return c.json(await loadZones(db));
});

adminRoutes.get("/cardapio", async (c) => c.json(await loadMenu(c.env.DB)));

adminRoutes.get("/cardapio/planilha", async (c) => {
  const db = c.env.DB;
  const modelo = c.req.query("modelo") === "1";
  let rows: ImportRow[];
  if (modelo) {
    rows = [
      { category: "Bolos", name: "Bolo de pote", description: "Massa fofinha com recheio cremoso", priceCents: 1400, available: true },
      { category: "Bebidas", name: "Café coado", description: "", priceCents: 600, available: true },
    ];
  } else {
    const menu = await loadMenu(db);
    const categoryName = new Map(menu.categories.map((category) => [category.id, category.name]));
    const order = new Map(menu.categories.map((category, index) => [category.id, index]));
    rows = [...menu.products]
      .sort((a, b) => (order.get(a.categoryId) ?? 0) - (order.get(b.categoryId) ?? 0))
      .map((product) => ({
        category: categoryName.get(product.categoryId) ?? "",
        name: product.name,
        description: product.description,
        priceCents: product.priceCents,
        available: product.available,
      }));
  }
  const file = modelo ? "modelo-cardapio.csv" : `cardapio-${new Date().toISOString().slice(0, 10)}.csv`;
  return c.body(writeSheet(rows), 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${file}"`,
  });
});

adminRoutes.post("/cardapio/importar", async (c) => {
  const db = c.env.DB;
  const parsed = importSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Confira a planilha. Alguma linha veio com dado inválido." }, 400);
  const keys = new Set(parsed.data.rows.map((row) => productKey(row.category, row.name)));
  if (keys.size !== parsed.data.rows.length) return c.json({ error: "A planilha tem produtos repetidos." }, 400);
  await saveMenuSnapshot(db);
  const summary = await importMenu(db, parsed.data.rows, parsed.data.mode === "trocar");
  await audit(db, c.get("user").id, "cardapio_importado", `${parsed.data.mode}: ${summary.created} novos, ${summary.updated} atualizados, ${summary.removed} removidos`);
  return c.json({ ...summary, menu: await loadMenu(db) });
});

adminRoutes.get("/cardapio/desfazer", async (c) => c.json({ at: await snapshotTime(c.env.DB) }));

adminRoutes.post("/cardapio/desfazer", async (c) => {
  const db = c.env.DB;
  if (!(await restoreMenuSnapshot(db))) return c.json({ error: "Não há importação para desfazer." }, 404);
  await audit(db, c.get("user").id, "importacao_desfeita");
  return c.json(await loadMenu(db));
});

adminRoutes.post("/categorias", async (c) => {
  const db = c.env.DB;
  const parsed = categorySchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Dê um nome para a categoria." }, 400);
  await db
    .prepare("INSERT INTO categories (name, position) VALUES (?1, (SELECT COALESCE(MAX(position), -1) + 1 FROM categories))")
    .bind(parsed.data.name)
    .run();
  await audit(db, c.get("user").id, "categoria_criada", parsed.data.name);
  return c.json(await loadMenu(db), 201);
});

adminRoutes.put("/categorias/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  const parsed = categorySchema.safeParse(await readJson(c));
  if (!id || !parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  await db.prepare("UPDATE categories SET name = ?1 WHERE id = ?2").bind(parsed.data.name, id).run();
  await audit(db, c.get("user").id, "categoria_editada", parsed.data.name);
  return c.json(await loadMenu(db));
});

adminRoutes.delete("/categorias/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  if (!id) return c.json({ error: "Categoria não encontrada." }, 404);
  const used = await db.prepare("SELECT id FROM products WHERE category_id = ?1 LIMIT 1").bind(id).first();
  if (used) return c.json({ error: "Mova ou apague os produtos desta categoria antes." }, 409);
  await db.prepare("DELETE FROM categories WHERE id = ?1").bind(id).run();
  await audit(db, c.get("user").id, "categoria_apagada", String(id));
  return c.json(await loadMenu(db));
});

adminRoutes.post("/categorias/ordem", async (c) => {
  const db = c.env.DB;
  const parsed = orderIdsSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  await db.batch(parsed.data.ids.map((id, position) => db.prepare("UPDATE categories SET position = ?1 WHERE id = ?2").bind(position, id)));
  return c.json(await loadMenu(db));
});

async function saveProductGroups(db: D1Database, productId: number, groupIds: number[]): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM product_option_groups WHERE product_id = ?1").bind(productId),
    ...groupIds.map((groupId, position) =>
      db
        .prepare(
          "INSERT INTO product_option_groups (product_id, group_id, position) SELECT ?1, id, ?3 FROM option_groups WHERE id = ?2",
        )
        .bind(productId, groupId, position),
    ),
  ]);
}

adminRoutes.post("/produtos", async (c) => {
  const db = c.env.DB;
  const parsed = productSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Confira os dados do produto." }, 400);
  const product = parsed.data;
  const category = await db.prepare("SELECT id FROM categories WHERE id = ?1").bind(product.categoryId).first();
  if (!category) return c.json({ error: "Escolha uma categoria." }, 400);
  const created = await db
    .prepare(
      `INSERT INTO products (category_id, name, description, price_cents, image_key, available, position)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(position), -1) + 1 FROM products WHERE category_id = ?1)) RETURNING id`,
    )
    .bind(product.categoryId, product.name, product.description, product.priceCents, product.imageKey, product.available ? 1 : 0)
    .first<{ id: number }>();
  if (created) await saveProductGroups(db, created.id, product.optionGroupIds);
  await audit(db, c.get("user").id, "produto_criado", product.name);
  return c.json(await loadMenu(db), 201);
});

adminRoutes.put("/produtos/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  const parsed = productSchema.safeParse(await readJson(c));
  if (!id || !parsed.success) return c.json({ error: parsed.success ? "Produto não encontrado." : parsed.error.issues[0]?.message }, 400);
  const product = parsed.data;
  const before = await db.prepare("SELECT name, price_cents FROM products WHERE id = ?1").bind(id).first<{ name: string; price_cents: number }>();
  if (!before) return c.json({ error: "Produto não encontrado." }, 404);
  await db
    .prepare(
      "UPDATE products SET category_id = ?1, name = ?2, description = ?3, price_cents = ?4, image_key = ?5, available = ?6 WHERE id = ?7",
    )
    .bind(product.categoryId, product.name, product.description, product.priceCents, product.imageKey, product.available ? 1 : 0, id)
    .run();
  await saveProductGroups(db, id, product.optionGroupIds);
  const priceNote = before.price_cents !== product.priceCents ? ` · preço ${before.price_cents} → ${product.priceCents}` : "";
  await audit(db, c.get("user").id, "produto_editado", `${product.name}${priceNote}`);
  return c.json(await loadMenu(db));
});

adminRoutes.post("/produtos/:id/disponivel", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  const parsed = z.object({ available: z.boolean() }).safeParse(await readJson(c));
  if (!id || !parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  await db.prepare("UPDATE products SET available = ?1 WHERE id = ?2").bind(parsed.data.available ? 1 : 0, id).run();
  return c.json(await loadMenu(db));
});

adminRoutes.delete("/produtos/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  if (!id) return c.json({ error: "Produto não encontrado." }, 404);
  const row = await db.prepare("SELECT name FROM products WHERE id = ?1").bind(id).first<{ name: string }>();
  await db.prepare("DELETE FROM products WHERE id = ?1").bind(id).run();
  await audit(db, c.get("user").id, "produto_apagado", row?.name ?? String(id));
  return c.json(await loadMenu(db));
});

adminRoutes.post("/produtos/ordem", async (c) => {
  const db = c.env.DB;
  const parsed = orderIdsSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Dados inválidos." }, 400);
  await db.batch(parsed.data.ids.map((id, position) => db.prepare("UPDATE products SET position = ?1 WHERE id = ?2").bind(position, id)));
  return c.json(await loadMenu(db));
});

async function saveGroupOptions(db: D1Database, groupId: number, options: z.infer<typeof optionGroupSchema>["options"]): Promise<void> {
  const keepIds = options.map((option) => option.id).filter((id): id is number => Boolean(id));
  const keepList = keepIds.length ? keepIds.join(",") : "0";
  await db.batch([
    db.prepare(`DELETE FROM options WHERE group_id = ?1 AND id NOT IN (${keepList})`).bind(groupId),
    ...options.map((option, position) =>
      option.id
        ? db
            .prepare("UPDATE options SET name = ?1, price_cents = ?2, available = ?3, position = ?4 WHERE id = ?5 AND group_id = ?6")
            .bind(option.name, option.priceCents, option.available ? 1 : 0, position, option.id, groupId)
        : db
            .prepare("INSERT INTO options (group_id, name, price_cents, available, position) VALUES (?1, ?2, ?3, ?4, ?5)")
            .bind(groupId, option.name, option.priceCents, option.available ? 1 : 0, position),
    ),
  ]);
}

adminRoutes.post("/grupos", async (c) => {
  const db = c.env.DB;
  const parsed = optionGroupSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Confira o grupo de opções." }, 400);
  const group = parsed.data;
  const created = await db
    .prepare("INSERT INTO option_groups (name, min_select, max_select, allow_repeat) VALUES (?1, ?2, ?3, ?4) RETURNING id")
    .bind(group.name, group.minSelect, group.maxSelect, group.allowRepeat ? 1 : 0)
    .first<{ id: number }>();
  if (created) await saveGroupOptions(db, created.id, group.options.map((option) => ({ ...option, id: undefined })));
  await audit(db, c.get("user").id, "grupo_criado", group.name);
  return c.json({ menu: await loadMenu(db), id: created?.id }, 201);
});

adminRoutes.put("/grupos/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  const parsed = optionGroupSchema.safeParse(await readJson(c));
  if (!id || !parsed.success) return c.json({ error: parsed.success ? "Grupo não encontrado." : parsed.error.issues[0]?.message }, 400);
  const group = parsed.data;
  await db
    .prepare("UPDATE option_groups SET name = ?1, min_select = ?2, max_select = ?3, allow_repeat = ?4 WHERE id = ?5")
    .bind(group.name, group.minSelect, group.maxSelect, group.allowRepeat ? 1 : 0, id)
    .run();
  await saveGroupOptions(db, id, group.options);
  await audit(db, c.get("user").id, "grupo_editado", group.name);
  return c.json({ menu: await loadMenu(db), id });
});

adminRoutes.delete("/grupos/:id", async (c) => {
  const db = c.env.DB;
  const id = idParam(c.req.param("id"));
  if (!id) return c.json({ error: "Grupo não encontrado." }, 404);
  await db.prepare("DELETE FROM option_groups WHERE id = ?1").bind(id).run();
  await audit(db, c.get("user").id, "grupo_apagado", String(id));
  return c.json(await loadMenu(db));
});

const imageSignatures: { extension: "jpg" | "png" | "webp"; matches: (bytes: Uint8Array) => boolean }[] = [
  { extension: "jpg", matches: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { extension: "png", matches: (bytes) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value) },
  {
    extension: "webp",
    matches: (bytes) =>
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP",
  },
];

adminRoutes.post("/imagens", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const length = Number(c.req.header("Content-Length") ?? "0");
  if (length > 1_500_000) return c.json({ error: "Imagem grande demais (máximo 1,5 MB)." }, 413);
  const buffer = new Uint8Array(await c.req.arrayBuffer());
  if (buffer.byteLength === 0 || buffer.byteLength > 1_500_000) return c.json({ error: "Imagem grande demais (máximo 1,5 MB)." }, 413);
  const signature = imageSignatures.find((candidate) => candidate.matches(buffer));
  if (!signature) return c.json({ error: "Envie uma imagem JPG, PNG ou WebP." }, 415);
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const key = [...randomBytes(24)].map((byte) => alphabet[byte % alphabet.length]).join("") + `.${signature.extension}`;
  const mime = signature.extension === "webp" ? "image/webp" : signature.extension === "png" ? "image/png" : "image/jpeg";
  await db.prepare("INSERT INTO images (key, mime, data, size, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(key, mime, buffer, buffer.byteLength, Date.now()).run();
  await audit(db, user.id, "imagem_enviada", key);
  return c.json({ key }, 201);
});

adminRoutes.get("/auditoria", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT at, action, details FROM audit_log ORDER BY id DESC LIMIT 100").all();
  return c.json(results);
});

adminRoutes.get("/backup", async (c) => {
  const db = c.env.DB;
  const tables = ["settings", "hours", "special_days", "categories", "products", "option_groups", "options", "product_option_groups", "delivery_zones", "orders", "order_items"];
  const results = await db.batch(tables.map((table) => db.prepare(`SELECT * FROM ${table}`)));
  const backup: Record<string, unknown> = { geradoEm: new Date().toISOString(), versao: 1 };
  tables.forEach((table, index) => {
    backup[table] = results[index].results;
  });
  await audit(db, c.get("user").id, "backup_exportado");
  c.header("Content-Disposition", `attachment; filename="backup-loja-${new Date().toISOString().slice(0, 10)}.json"`);
  return c.json(backup);
});

adminRoutes.post("/clientes/apagar", async (c) => {
  const db = c.env.DB;
  const parsed = z.object({ phone: z.string().max(20) }).safeParse(await readJson(c));
  const phone = parsed.success ? normalizeBrazilPhone(parsed.data.phone) : null;
  if (!phone) return c.json({ error: "Informe o telefone com DDD." }, 400);
  const result = await db
    .prepare("UPDATE orders SET customer_name = 'Cliente removido', customer_phone = '', address = '' WHERE customer_phone = ?1")
    .bind(phone)
    .run();
  await audit(db, c.get("user").id, "dados_cliente_apagados", `${result.meta.changes ?? 0} pedidos`);
  return c.json({ orders: result.meta.changes ?? 0 });
});
