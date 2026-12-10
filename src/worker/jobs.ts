import type { Env } from "./env";
import { audit, loadSettings } from "./data";
import { pixUnpaidReason } from "../shared/status";

export async function cancelUnpaidPix(env: Env, now = Date.now()): Promise<number> {
  const db = env.DB;
  const settings = await loadSettings(db);
  if (!settings.pixAutoCancelMinutes) return 0;
  const limit = now - settings.pixAutoCancelMinutes * 60_000;
  const { results } = await db
    .prepare(
      `UPDATE orders SET status = 'cancelado', updated_at = ?1, cancel_reason = ?2
       WHERE status = 'aguardando_pagamento' AND payment = 'pix' AND created_at <= ?3 RETURNING code`,
    )
    .bind(now, pixUnpaidReason, limit)
    .all<{ code: string }>();
  if (results.length) await audit(db, null, "pix_cancelado_sozinho", results.map((row) => `#${row.code}`).join(", "));
  return results.length;
}

export async function cleanUp(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?1").bind(now),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(now),
  ]);
}

export async function runScheduled(env: Env): Promise<void> {
  await cancelUnpaidPix(env);
  await cleanUp(env);
}
