import { createVapidKeys, sendPush, type PushMessage, type PushTarget, type VapidKeys } from "./push";

export async function vapidKeys(db: D1Database): Promise<VapidKeys> {
  const stored = await db.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first<{ value: string }>();
  if (stored) return JSON.parse(stored.value) as VapidKeys;
  const created = await createVapidKeys();
  await db.prepare("INSERT OR IGNORE INTO app_keys (name, value) VALUES ('vapid', ?1)").bind(JSON.stringify(created)).run();
  const saved = await db.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first<{ value: string }>();
  return JSON.parse(saved!.value) as VapidKeys;
}

export async function pushToDevices(db: D1Database, origin: string, message: PushMessage, where = "1 = 1", params: unknown[] = []): Promise<{ sent: number; failed: number }> {
  const { results } = await db
    .prepare(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE ${where}`)
    .bind(...params)
    .all<PushTarget>();
  if (!results.length) return { sent: 0, failed: 0 };
  const keys = await vapidKeys(db);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    results.map(async (target) => {
      let result;
      try {
        result = await sendPush(target, message, keys, origin);
      } catch {
        result = "failed" as const;
      }
      if (result === "ok") {
        sent++;
        await db.prepare("UPDATE push_subscriptions SET last_ok_at = ?1 WHERE endpoint = ?2").bind(Date.now(), target.endpoint).run();
      } else {
        failed++;
        if (result === "gone") await db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1").bind(target.endpoint).run();
      }
    }),
  );
  return { sent, failed };
}
