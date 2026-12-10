import type {
  AdminOrder,
  DeliveryZone,
  Menu,
  OpeningRange,
  OptionGroup,
  SpecialDay,
  OrderStatus,
  Product,
  PublicOrderItem,
  StoreSettings,
} from "../shared/types";
import { normalizePixKey } from "../shared/pix";

export const defaultSettings: StoreSettings = {
  name: "Minha loja",
  tagline: "",
  logoKey: null,
  coverKey: null,
  accent: "#D9472B",
  whatsapp: "",
  address: "",
  pixKeyType: "phone",
  pixKey: "",
  pixName: "",
  pixCity: "",
  deliveryEnabled: true,
  pickupEnabled: true,
  payOnDeliveryCash: true,
  payOnDeliveryCard: true,
  minOrderCents: 0,
  freeDeliveryAboveCents: 0,
  etaText: "30–45 min",
  soldOutMode: "dim",
  closedNow: false,
  pixAutoCancelMinutes: 0,
  privacyText: "",
  timezone: "America/Sao_Paulo",
};

export async function loadSettings(db: D1Database): Promise<StoreSettings> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const stored: Record<string, unknown> = {};
  for (const row of results) {
    try {
      stored[row.key] = JSON.parse(row.value);
    } catch {
      continue;
    }
  }
  const merged = { ...defaultSettings } as Record<string, unknown>;
  for (const key of Object.keys(defaultSettings)) {
    if (key in stored) merged[key] = stored[key];
  }
  return merged as unknown as StoreSettings;
}

export async function saveSettings(db: D1Database, changes: Partial<StoreSettings>): Promise<void> {
  const statements = Object.entries(changes)
    .filter(([key, value]) => key in defaultSettings && value !== undefined)
    .map(([key, value]) =>
      db
        .prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(key, JSON.stringify(value)),
    );
  if (statements.length) await db.batch(statements);
}

export function pixEnabled(settings: StoreSettings): boolean {
  return Boolean(normalizePixKey(settings.pixKeyType, settings.pixKey) && settings.pixName.trim() && settings.pixCity.trim());
}

export async function loadHours(db: D1Database): Promise<OpeningRange[]> {
  const { results } = await db
    .prepare("SELECT weekday, opens, closes FROM hours ORDER BY weekday, opens")
    .all<OpeningRange>();
  return results;
}

export async function loadSpecialDays(db: D1Database): Promise<SpecialDay[]> {
  const { results } = await db
    .prepare("SELECT day, closed, opens, closes, note FROM special_days ORDER BY day")
    .all<{ day: string; closed: number; opens: string; closes: string; note: string }>();
  return results.map((row) => ({ day: row.day, closed: row.closed === 1, opens: row.opens, closes: row.closes, note: row.note }));
}

export async function loadZones(db: D1Database): Promise<DeliveryZone[]> {
  const { results } = await db
    .prepare("SELECT id, name, fee_cents, active FROM delivery_zones ORDER BY position, name")
    .all<{ id: number; name: string; fee_cents: number; active: number }>();
  return results.map((row) => ({ id: row.id, name: row.name, feeCents: row.fee_cents, active: row.active === 1 }));
}

export async function loadMenu(db: D1Database): Promise<Menu> {
  const [categories, products, links, groups, options] = await db.batch([
    db.prepare("SELECT id, name, position FROM categories ORDER BY position, id"),
    db.prepare(
      "SELECT id, category_id, name, description, price_cents, image_key, available, position FROM products ORDER BY position, id",
    ),
    db.prepare("SELECT product_id, group_id FROM product_option_groups ORDER BY position"),
    db.prepare("SELECT id, name, min_select, max_select, allow_repeat FROM option_groups ORDER BY id"),
    db.prepare("SELECT id, group_id, name, price_cents, available FROM options ORDER BY position, id"),
  ]);

  const groupIdsByProduct = new Map<number, number[]>();
  for (const link of links.results as { product_id: number; group_id: number }[]) {
    const list = groupIdsByProduct.get(link.product_id) ?? [];
    list.push(link.group_id);
    groupIdsByProduct.set(link.product_id, list);
  }

  const optionGroups: OptionGroup[] = (
    groups.results as { id: number; name: string; min_select: number; max_select: number; allow_repeat: number }[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    minSelect: row.min_select,
    maxSelect: row.max_select,
    allowRepeat: row.allow_repeat === 1,
    options: [],
  }));
  const groupById = new Map(optionGroups.map((group) => [group.id, group]));
  for (const row of options.results as { id: number; group_id: number; name: string; price_cents: number; available: number }[]) {
    groupById.get(row.group_id)?.options.push({
      id: row.id,
      name: row.name,
      priceCents: row.price_cents,
      available: row.available === 1,
    });
  }

  const productList: Product[] = (
    products.results as {
      id: number;
      category_id: number;
      name: string;
      description: string;
      price_cents: number;
      image_key: string | null;
      available: number;
      position: number;
    }[]
  ).map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    imageKey: row.image_key,
    available: row.available === 1,
    position: row.position,
    optionGroupIds: groupIdsByProduct.get(row.id) ?? [],
  }));

  return {
    categories: categories.results as { id: number; name: string; position: number }[],
    products: productList,
    groups: optionGroups,
  };
}

interface OrderRow {
  id: number;
  code: string;
  created_at: number;
  updated_at: number;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  fulfillment: "delivery" | "pickup";
  address: string;
  zone_name: string;
  payment: "pix" | "cash" | "card";
  change_for_cents: number | null;
  subtotal_cents: number;
  delivery_cents: number;
  total_cents: number;
  cancel_reason: string;
  paid_at: number | null;
}

interface ItemRow {
  order_id: number;
  name: string;
  quantity: number;
  options_text: string;
  note: string;
  line_total_cents: number;
}

export async function loadOrders(db: D1Database, where: string, params: unknown[]): Promise<AdminOrder[]> {
  const { results: orders } = await db
    .prepare(`SELECT * FROM orders WHERE ${where} ORDER BY created_at DESC LIMIT 300`)
    .bind(...params)
    .all<OrderRow>();
  if (orders.length === 0) return [];
  const ids = orders.map((order) => order.id);
  const placeholders = ids.map((_, index) => `?${index + 1}`).join(",");
  const { results: items } = await db
    .prepare(
      `SELECT order_id, name, quantity, options_text, note, line_total_cents FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id`,
    )
    .bind(...ids)
    .all<ItemRow>();
  const itemsByOrder = new Map<number, PublicOrderItem[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      name: item.name,
      quantity: item.quantity,
      optionsText: item.options_text,
      note: item.note,
      lineTotalCents: item.line_total_cents,
    });
    itemsByOrder.set(item.order_id, list);
  }
  return orders.map((row) => ({
    id: row.id,
    code: row.code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    fulfillment: row.fulfillment,
    address: row.address,
    zoneName: row.zone_name,
    payment: row.payment,
    changeForCents: row.change_for_cents,
    subtotalCents: row.subtotal_cents,
    deliveryCents: row.delivery_cents,
    totalCents: row.total_cents,
    cancelReason: row.cancel_reason,
    paidAt: row.paid_at,
    items: itemsByOrder.get(row.id) ?? [],
  }));
}

export async function audit(db: D1Database, userId: number | null, action: string, details = ""): Promise<void> {
  await db
    .prepare("INSERT INTO audit_log (at, user_id, action, details) VALUES (?1, ?2, ?3, ?4)")
    .bind(Date.now(), userId, action, details.slice(0, 500))
    .run();
}

const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function newOrderCode(): string {
  let code = "";
  while (code.length < 6) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0];
    if (byte < codeAlphabet.length * 8) code += codeAlphabet[byte % codeAlphabet.length];
  }
  return code;
}
