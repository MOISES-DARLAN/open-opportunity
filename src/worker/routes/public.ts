import { Hono } from "hono";
import type { AppBindings } from "../env";
import { checkoutSchema } from "../../shared/schemas";
import { priceOrder, PricingError } from "../../shared/pricing";
import { openStatus, upcomingSpecials } from "../../shared/hours";
import { normalizeBrazilPhone } from "../../shared/phone";
import { buildPixPayload } from "../../shared/pix";
import { initialStatus, payDeadline } from "../../shared/status";
import type { PublicOrder, PublicStore } from "../../shared/types";
import { loadHours, loadMenu, loadOrders, loadSettings, loadSpecialDays, loadZones, newOrderCode, pixEnabled } from "../data";
import { hit } from "../guard";
import { formatMoney } from "../../shared/money";
import { pushToDevices } from "../notify";

export const publicRoutes = new Hono<AppBindings>();

publicRoutes.get("/loja", async (c) => {
  const db = c.env.DB;
  const [settings, hours, menu, zones, specials] = await Promise.all([loadSettings(db), loadHours(db), loadMenu(db), loadZones(db), loadSpecialDays(db)]);
  const visibleProducts = menu.products.filter((product) => product.available || settings.soldOutMode === "dim");
  const usedGroups = new Set(visibleProducts.flatMap((product) => product.optionGroupIds));
  const body: PublicStore = {
    settings: {
      name: settings.name,
      tagline: settings.tagline,
      logoKey: settings.logoKey,
      coverKey: settings.coverKey,
      accent: settings.accent,
      whatsapp: settings.whatsapp,
      deliveryEnabled: settings.deliveryEnabled,
      pickupEnabled: settings.pickupEnabled,
      payOnDeliveryCash: settings.payOnDeliveryCash,
      payOnDeliveryCard: settings.payOnDeliveryCard,
      minOrderCents: settings.minOrderCents,
      freeDeliveryAboveCents: settings.freeDeliveryAboveCents,
      etaText: settings.etaText,
      soldOutMode: settings.soldOutMode,
      pixAutoCancelMinutes: settings.pixAutoCancelMinutes,
      pixEnabled: pixEnabled(settings),
    },
    status: openStatus(hours, new Date(), settings.timezone, settings.closedNow, specials),
    hours,
    specialDays: upcomingSpecials(specials, new Date(), settings.timezone),
    menu: {
      categories: menu.categories.filter((category) => visibleProducts.some((product) => product.categoryId === category.id)),
      products: visibleProducts,
      groups: menu.groups
        .filter((group) => usedGroups.has(group.id))
        .map((group) => ({ ...group, options: group.options.filter((option) => option.available) })),
    },
    zones: zones.filter((zone) => zone.active),
  };
  c.header("Cache-Control", "no-store");
  return c.json(body);
});

publicRoutes.get("/privacidade", async (c) => {
  const settings = await loadSettings(c.env.DB);
  return c.json({ name: settings.name, text: settings.privacyText });
});

publicRoutes.post("/pedidos", async (c) => {
  const db = c.env.DB;
  if (!(await hit(db, `pedido:ip:${c.get("ipKey")}`, 20, 600))) {
    return c.json({ error: "Muitos pedidos seguidos. Espere alguns minutos." }, 429);
  }
  const parsed = checkoutSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Confira os dados do pedido." }, 400);
  const input = parsed.data;
  if (input.website) return c.json({ error: "Confira os dados do pedido." }, 400);

  const phone = normalizeBrazilPhone(input.customerPhone);
  if (!phone) return c.json({ error: "Informe um WhatsApp com DDD." }, 400);
  if (!(await hit(db, `pedido:tel:${phone}`, 5, 600))) {
    return c.json({ error: "Muitos pedidos seguidos neste número. Espere alguns minutos." }, 429);
  }

  const [settings, hours, menu, zones, specials] = await Promise.all([loadSettings(db), loadHours(db), loadMenu(db), loadZones(db), loadSpecialDays(db)]);
  if (!openStatus(hours, new Date(), settings.timezone, settings.closedNow, specials).open) {
    return c.json({ error: "A loja está fechada agora." }, 409);
  }

  let priced;
  try {
    priced = priceOrder(menu, zones, { ...settings, pixEnabled: pixEnabled(settings) }, { ...input, customerPhone: phone });
  } catch (error) {
    if (error instanceof PricingError) return c.json({ error: error.message }, 409);
    throw error;
  }

  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newOrderCode();
    const orderInsert = db
      .prepare(
        `INSERT INTO orders (code, created_at, updated_at, status, customer_name, customer_phone, fulfillment, address, zone_name,
          payment, change_for_cents, subtotal_cents, delivery_cents, total_cents)
         VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
      )
      .bind(
        code,
        now,
        initialStatus(input.payment),
        input.customerName,
        phone,
        input.fulfillment,
        input.fulfillment === "delivery" ? input.address : "",
        priced.zoneName,
        input.payment,
        input.payment === "cash" ? input.changeForCents : null,
        priced.subtotalCents,
        priced.deliveryCents,
        priced.totalCents,
      );
    const itemInserts = priced.lines.map((line) =>
      db
        .prepare(
          `INSERT INTO order_items (order_id, product_id, name, quantity, unit_price_cents, options_text, note, line_total_cents)
           SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM orders WHERE code = ?1`,
        )
        .bind(code, line.productId, line.name, line.quantity, line.unitPriceCents, line.optionsText, line.note, line.lineTotalCents),
    );
    try {
      await db.batch([orderInsert, ...itemInserts]);
      const firstName = input.customerName.split(" ")[0];
      const how = input.fulfillment === "delivery" ? "Entrega" : "Retirada";
      const pay = input.payment === "pix" ? "Pix" : input.payment === "cash" ? "Dinheiro" : "Cartão";
      c.executionCtx.waitUntil(
        pushToDevices(db, new URL(c.req.url).origin, {
          title: `Pedido novo #${code}`,
          body: `${firstName} · ${how} · ${formatMoney(priced.totalCents)} · ${pay}`,
          url: "/painel",
          tag: `pedido-${code}`,
        }).catch((error) => console.error("aviso", error)),
      );
      return c.json({ code }, 201);
    } catch (error) {
      if (!String(error).includes("UNIQUE")) throw error;
    }
  }
  return c.json({ error: "Não foi possível registrar o pedido. Tente de novo." }, 500);
});

publicRoutes.get("/pedidos/:code", async (c) => {
  const db = c.env.DB;
  if (!(await hit(db, `consulta:ip:${c.get("ipKey")}`, 120, 600))) {
    return c.json({ error: "Muitas consultas. Espere alguns minutos." }, 429);
  }
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!/^[2-9A-Z]{6}$/.test(code)) return c.json({ error: "Pedido não encontrado." }, 404);
  const [order] = await loadOrders(db, "code = ?1", [code]);
  if (!order) return c.json({ error: "Pedido não encontrado." }, 404);
  const settings = await loadSettings(db);

  let pixPayload: string | null = null;
  if (order.payment === "pix" && order.status === "aguardando_pagamento" && pixEnabled(settings)) {
    pixPayload = buildPixPayload({
      keyType: settings.pixKeyType,
      key: settings.pixKey,
      name: settings.pixName,
      city: settings.pixCity,
      amountCents: order.totalCents,
      txid: `PED${order.code}`,
    });
  }

  const body: PublicOrder = {
    code: order.code,
    status: order.status,
    createdAt: order.createdAt,
    firstName: order.customerName.split(" ")[0],
    fulfillment: order.fulfillment,
    zoneName: order.zoneName,
    payment: order.payment,
    items: order.items,
    subtotalCents: order.subtotalCents,
    deliveryCents: order.deliveryCents,
    totalCents: order.totalCents,
    pixPayload,
    payDeadline: pixPayload ? payDeadline(order.createdAt, settings.pixAutoCancelMinutes) : null,
    storeName: settings.name,
    storeWhatsapp: settings.whatsapp,
    accent: settings.accent,
    cancelReason: order.cancelReason,
  };
  c.header("Cache-Control", "no-store");
  return c.json(body);
});
