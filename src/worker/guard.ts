import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppBindings } from "./env";
import { randomToken, sha256Hex } from "./crypto";

export const sessionCookie = "__Host-sessao";
const sessionDays = 14;

export async function hit(db: D1Database, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ?3 THEN ?2 ELSE rate_limits.reset_at END
       RETURNING count`,
    )
    .bind(key, now + windowSeconds * 1000, now)
    .first<{ count: number }>();
  if (Math.random() < 0.02) {
    await db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?1").bind(now).run();
  }
  return (row?.count ?? 0) <= limit;
}

export const clientKey: MiddlewareHandler<AppBindings> = async (c, next) => {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  c.set("ipKey", (await sha256Hex(`ip:${ip}`)).slice(0, 32));
  await next();
};

export const sameOrigin: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    const expected = new URL(c.req.url).origin;
    if (origin && origin !== expected) return c.json({ error: "Origem não permitida." }, 403);
    if (c.req.header("X-Requested-With") !== "cardapio") return c.json({ error: "Requisição inválida." }, 403);
  }
  await next();
};

export async function startSession(c: Context<AppBindings>, userId: number): Promise<void> {
  const token = randomToken();
  const now = Date.now();
  await c.env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?1, ?2, ?3, ?4, ?3, ?5)",
  )
    .bind(await sha256Hex(token), userId, now, now + sessionDays * 86_400_000, (c.req.header("User-Agent") ?? "").slice(0, 200))
    .run();
  setCookie(c, sessionCookie, token, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Strict",
    maxAge: sessionDays * 86_400,
  });
}

export async function endSession(c: Context<AppBindings>): Promise<void> {
  const token = getCookie(c, sessionCookie);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM push_subscriptions WHERE session_hash = ?1").bind(tokenHash),
      c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(tokenHash),
    ]);
  }
  deleteCookie(c, sessionCookie, { path: "/", secure: true });
}

export const requireUser: MiddlewareHandler<AppBindings> = async (c, next) => {
  const token = getCookie(c, sessionCookie);
  if (!token) return c.json({ error: "Faça login para continuar." }, 401);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT s.user_id, s.last_seen_at, u.email, u.totp_enabled FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
  )
    .bind(tokenHash, now)
    .first<{ user_id: number; last_seen_at: number; email: string; totp_enabled: number }>();
  if (!row) {
    deleteCookie(c, sessionCookie, { path: "/", secure: true });
    return c.json({ error: "Sua sessão expirou. Entre de novo." }, 401);
  }
  if (now - row.last_seen_at > 300_000) {
    await c.env.DB.prepare("UPDATE sessions SET last_seen_at = ?1 WHERE token_hash = ?2").bind(now, tokenHash).run();
  }
  c.set("user", { id: row.user_id, email: row.email, totpEnabled: row.totp_enabled === 1, tokenHash });
  await next();
};
