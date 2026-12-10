import type { ImportRow } from "../shared/planilha";
import { productKey } from "../shared/planilha";

interface Snapshot {
  at: number;
  categories: { id: number; name: string; position: number }[];
  products: Record<string, unknown>[];
  links: { product_id: number; group_id: number; position: number }[];
}

export async function saveMenuSnapshot(db: D1Database): Promise<void> {
  const [categories, products, links] = await db.batch([
    db.prepare("SELECT id, name, position FROM categories"),
    db.prepare("SELECT id, category_id, name, description, price_cents, image_key, available, position FROM products"),
    db.prepare("SELECT product_id, group_id, position FROM product_option_groups"),
  ]);
  const snapshot: Snapshot = {
    at: Date.now(),
    categories: categories.results as Snapshot["categories"],
    products: products.results as Snapshot["products"],
    links: links.results as Snapshot["links"],
  };
  await db
    .prepare("INSERT INTO app_keys (name, value) VALUES ('cardapio-backup', ?1) ON CONFLICT(name) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(snapshot))
    .run();
}

export async function snapshotTime(db: D1Database): Promise<number | null> {
  const row = await db.prepare("SELECT json_extract(value, '$.at') AS at FROM app_keys WHERE name = 'cardapio-backup'").first<{ at: number }>();
  return row?.at ?? null;
}

export async function restoreMenuSnapshot(db: D1Database): Promise<boolean> {
  const row = await db.prepare("SELECT value FROM app_keys WHERE name = 'cardapio-backup'").first<{ value: string }>();
  if (!row) return false;
  const snapshot = JSON.parse(row.value) as Snapshot;
  await db.batch([
    db.prepare("DELETE FROM product_option_groups"),
    db.prepare("DELETE FROM products"),
    db.prepare("DELETE FROM categories"),
    db
      .prepare(
        `INSERT INTO categories (id, name, position)
         SELECT json_extract(value, '$.id'), json_extract(value, '$.name'), json_extract(value, '$.position') FROM json_each(?1)`,
      )
      .bind(JSON.stringify(snapshot.categories)),
    db
      .prepare(
        `INSERT INTO products (id, category_id, name, description, price_cents, image_key, available, position)
         SELECT json_extract(value, '$.id'), json_extract(value, '$.category_id'), json_extract(value, '$.name'), json_extract(value, '$.description'),
           json_extract(value, '$.price_cents'), json_extract(value, '$.image_key'), json_extract(value, '$.available'), json_extract(value, '$.position')
         FROM json_each(?1)`,
      )
      .bind(JSON.stringify(snapshot.products)),
    db
      .prepare(
        `INSERT INTO product_option_groups (product_id, group_id, position)
         SELECT json_extract(value, '$.product_id'), json_extract(value, '$.group_id'), json_extract(value, '$.position') FROM json_each(?1)
         WHERE json_extract(value, '$.group_id') IN (SELECT id FROM option_groups)`,
      )
      .bind(JSON.stringify(snapshot.links)),
    db.prepare("DELETE FROM app_keys WHERE name = 'cardapio-backup'"),
  ]);
  return true;
}

export interface ImportSummary {
  created: number;
  updated: number;
  removed: number;
}

export async function importMenu(db: D1Database, rows: ImportRow[], replace: boolean): Promise<ImportSummary> {
  const [categoryResult, productResult] = await db.batch([
    db.prepare("SELECT id, name, position FROM categories ORDER BY position, id"),
    db.prepare("SELECT p.id, p.name, c.name AS category FROM products p JOIN categories c ON c.id = p.category_id"),
  ]);
  const categories = categoryResult.results as { id: number; name: string; position: number }[];
  const products = productResult.results as { id: number; name: string; category: string }[];

  const categoryByKey = new Map(categories.map((category) => [productKey(category.name, ""), category.id]));
  const productByKey = new Map(products.map((product) => [productKey(product.category, product.name), product.id]));

  let nextPosition = categories.reduce((max, category) => Math.max(max, category.position), -1) + 1;
  const newCategories: { name: string; position: number }[] = [];
  for (const row of rows) {
    const key = productKey(row.category, "");
    if (!categoryByKey.has(key) && !newCategories.some((category) => productKey(category.name, "") === key)) {
      newCategories.push({ name: row.category, position: nextPosition++ });
    }
  }

  const updates: Record<string, unknown>[] = [];
  const inserts: Record<string, unknown>[] = [];
  const kept = new Set<number>();
  rows.forEach((row, index) => {
    const existing = productByKey.get(productKey(row.category, row.name));
    const base = { description: row.description, price: row.priceCents, available: row.available ? 1 : 0 };
    if (existing) {
      kept.add(existing);
      updates.push({ id: existing, ...base });
    } else {
      const key = productKey(row.category, "");
      const categoryId = categoryByKey.get(key);
      const category = newCategories.find((item) => productKey(item.name, "") === key)?.name ?? row.category;
      inserts.push({ categoryId: categoryId ?? null, category, name: row.name, position: index, ...base });
    }
  });
  const removed = replace ? products.filter((product) => !kept.has(product.id)).map((product) => product.id) : [];

  const statements: D1PreparedStatement[] = [];
  if (newCategories.length) {
    statements.push(
      db
        .prepare("INSERT INTO categories (name, position) SELECT json_extract(value, '$.name'), json_extract(value, '$.position') FROM json_each(?1)")
        .bind(JSON.stringify(newCategories)),
    );
  }
  if (updates.length) {
    statements.push(
      db
        .prepare(
          `UPDATE products SET description = json_extract(j.value, '$.description'), price_cents = json_extract(j.value, '$.price'),
             available = json_extract(j.value, '$.available')
           FROM json_each(?1) AS j WHERE products.id = json_extract(j.value, '$.id')`,
        )
        .bind(JSON.stringify(updates)),
    );
  }
  if (inserts.length) {
    statements.push(
      db
        .prepare(
          `INSERT INTO products (category_id, name, description, price_cents, available, position)
           SELECT COALESCE(json_extract(value, '$.categoryId'), (SELECT id FROM categories WHERE name = json_extract(value, '$.category') ORDER BY id DESC LIMIT 1)),
             json_extract(value, '$.name'), json_extract(value, '$.description'), json_extract(value, '$.price'), json_extract(value, '$.available'),
             json_extract(value, '$.position') + 1000
           FROM json_each(?1)`,
        )
        .bind(JSON.stringify(inserts)),
    );
  }
  if (removed.length) {
    statements.push(db.prepare("DELETE FROM products WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(removed)));
    statements.push(db.prepare("DELETE FROM categories WHERE id NOT IN (SELECT DISTINCT category_id FROM products)"));
  }
  if (statements.length) await db.batch(statements);
  return { created: inserts.length, updated: updates.length, removed: removed.length };
}
