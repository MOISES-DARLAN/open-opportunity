import { Hono } from "hono";
import { z } from "zod";
import type { AppBindings } from "../env";
import { loginSchema, passwordSchema, setupSchema } from "../../shared/schemas";
import { audit } from "../data";
import { dummyPasswordHash, hashPassword, needsRehash, randomBytes, sha256Hex, timingSafeEqualText, toBase32, verifyPassword, verifyTotp } from "../crypto";
import { endSession, hit, requireUser, startSession } from "../guard";

export const accountRoutes = new Hono<AppBindings>();

async function hasOwner(db: D1Database): Promise<boolean> {
  return Boolean(await db.prepare("SELECT id FROM users LIMIT 1").first());
}

accountRoutes.get("/setup", async (c) => {
  return c.json({ needsSetup: !(await hasOwner(c.env.DB)), hasSetupCode: Boolean(c.env.SETUP_CODE) });
});

accountRoutes.post("/setup", async (c) => {
  const db = c.env.DB;
  if (await hasOwner(db)) return c.json({ error: "Esta loja já foi configurada." }, 403);
  if (!c.env.SETUP_CODE) return c.json({ error: "O código de instalação não foi definido na Cloudflare." }, 503);
  if (!(await hit(db, `setup:${c.get("ipKey")}`, 10, 3600))) {
    return c.json({ error: "Tentativas demais. Espere uma hora." }, 429);
  }
  const body = await c.req.json().catch(() => null);
  const codeOnly = z.object({ code: z.string().max(200), checkOnly: z.literal(true) }).safeParse(body);
  if (codeOnly.success) {
    const valid = await timingSafeEqualText(codeOnly.data.code, c.env.SETUP_CODE);
    return valid ? c.json({ ok: true }) : c.json({ error: "Código de instalação incorreto." }, 403);
  }
  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  if (!(await timingSafeEqualText(parsed.data.code, c.env.SETUP_CODE))) {
    return c.json({ error: "Código de instalação incorreto." }, 403);
  }
  const created = await db
    .prepare(
      "INSERT INTO users (email, password_hash, created_at) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING id",
    )
    .bind(parsed.data.email, await hashPassword(parsed.data.password), Date.now())
    .first<{ id: number }>();
  if (!created) return c.json({ error: "Esta loja já foi configurada." }, 403);
  await audit(db, created.id, "instalacao", "Conta da dona criada");
  await startSession(c, created.id);
  return c.json({ ok: true }, 201);
});

accountRoutes.post("/entrar", async (c) => {
  const db = c.env.DB;
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Confira e-mail e senha." }, 400);
  const { email, password, code } = parsed.data;
  const emailKey = await sha256Hex(email);
  const ipAllowed = await hit(db, `login:ip:${c.get("ipKey")}`, 20, 900);
  const pairAllowed = await hit(db, `login:par:${c.get("ipKey")}:${emailKey.slice(0, 32)}`, 8, 900);
  const emailAllowed = await hit(db, `login:email:${emailKey}`, 200, 900);
  if (!ipAllowed || !pairAllowed || !emailAllowed) {
    return c.json({ error: "Tentativas demais. Espere 15 minutos para tentar de novo." }, 429);
  }
  const user = await db
    .prepare("SELECT id, password_hash, totp_enabled, totp_secret, totp_last_counter FROM users WHERE email = ?1")
    .bind(email)
    .first<{ id: number; password_hash: string; totp_enabled: number; totp_secret: string | null; totp_last_counter: number }>();
  const passwordOk = await verifyPassword(password, user?.password_hash ?? dummyPasswordHash);
  if (!user || !passwordOk) {
    if (user) await audit(db, user.id, "login_falhou");
    return c.json({ error: "E-mail ou senha incorretos." }, 401);
  }
  if (user.totp_enabled === 1 && user.totp_secret) {
    if (!code) return c.json({ needsCode: true }, 200);
    const counter = await verifyTotp(user.totp_secret, code, user.totp_last_counter);
    if (counter === null) return c.json({ error: "Código de verificação incorreto." }, 401);
    await db.prepare("UPDATE users SET totp_last_counter = ?1 WHERE id = ?2").bind(counter, user.id).run();
  }
  if (needsRehash(user.password_hash)) {
    await db.prepare("UPDATE users SET password_hash = ?1 WHERE id = ?2").bind(await hashPassword(password), user.id).run();
  }
  await startSession(c, user.id);
  await audit(db, user.id, "login");
  return c.json({ ok: true });
});

accountRoutes.post("/sair", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

accountRoutes.get("/eu", requireUser, async (c) => {
  const user = c.get("user");
  return c.json({ email: user.email, totpEnabled: user.totpEnabled });
});

accountRoutes.post("/senha", requireUser, async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const parsed = z.object({ current: z.string().max(200), next: passwordSchema }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  if (!(await hit(db, `senha:${user.id}`, 5, 900))) return c.json({ error: "Tentativas demais. Espere 15 minutos." }, 429);
  const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(parsed.data.current, row.password_hash))) {
    return c.json({ error: "A senha atual está incorreta." }, 401);
  }
  await db.batch([
    db.prepare("UPDATE users SET password_hash = ?1 WHERE id = ?2").bind(await hashPassword(parsed.data.next), user.id),
    db.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash != ?2").bind(user.id, user.tokenHash),
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?1 AND session_hash != ?2").bind(user.id, user.tokenHash),
  ]);
  await audit(db, user.id, "senha_trocada", "Outras sessões e avisos encerrados");
  return c.json({ ok: true });
});

accountRoutes.get("/sessoes", requireUser, async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    "SELECT token_hash, created_at, last_seen_at, user_agent FROM sessions WHERE user_id = ?1 AND expires_at > ?2 ORDER BY last_seen_at DESC",
  )
    .bind(user.id, Date.now())
    .all<{ token_hash: string; created_at: number; last_seen_at: number; user_agent: string }>();
  return c.json(
    results.map((row) => ({
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      userAgent: row.user_agent,
      current: row.token_hash === user.tokenHash,
    })),
  );
});

accountRoutes.post("/sessoes/encerrar-outras", requireUser, async (c) => {
  const user = c.get("user");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ?1 AND session_hash != ?2").bind(user.id, user.tokenHash),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token_hash != ?2").bind(user.id, user.tokenHash),
  ]);
  await audit(c.env.DB, user.id, "sessoes_encerradas", "Avisos dos outros aparelhos desligados");
  return c.json({ ok: true });
});

accountRoutes.post("/2fa/iniciar", requireUser, async (c) => {
  const user = c.get("user");
  if (user.totpEnabled) return c.json({ error: "A verificação em duas etapas já está ativa." }, 409);
  const secret = toBase32(randomBytes(20));
  await c.env.DB.prepare("UPDATE users SET totp_secret = ?1, totp_last_counter = 0 WHERE id = ?2").bind(secret, user.id).run();
  const label = encodeURIComponent(`Cardápio:${user.email}`);
  return c.json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Card%C3%A1pio&algorithm=SHA1&digits=6&period=30` });
});

accountRoutes.post("/2fa/ativar", requireUser, async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const parsed = z.object({ code: z.string().regex(/^\d{6}$/) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Digite os 6 números do aplicativo." }, 400);
  if (!(await hit(db, `2fa:${user.id}`, 10, 900))) return c.json({ error: "Tentativas demais. Espere 15 minutos." }, 429);
  const row = await db.prepare("SELECT totp_secret FROM users WHERE id = ?1").bind(user.id).first<{ totp_secret: string | null }>();
  if (!row?.totp_secret) return c.json({ error: "Comece a configuração de novo." }, 409);
  const counter = await verifyTotp(row.totp_secret, parsed.data.code, 0);
  if (counter === null) return c.json({ error: "Código incorreto. Confira o horário do celular." }, 401);
  await db.prepare("UPDATE users SET totp_enabled = 1, totp_last_counter = ?1 WHERE id = ?2").bind(counter, user.id).run();
  await audit(db, user.id, "2fa_ativada");
  return c.json({ ok: true });
});

accountRoutes.post("/2fa/desativar", requireUser, async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const parsed = z.object({ password: z.string().max(200) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Informe a senha." }, 400);
  if (!(await hit(db, `2fa:${user.id}`, 10, 900))) return c.json({ error: "Tentativas demais. Espere 15 minutos." }, 429);
  const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(parsed.data.password, row.password_hash))) {
    return c.json({ error: "Senha incorreta." }, 401);
  }
  await db.prepare("UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?1").bind(user.id).run();
  await audit(db, user.id, "2fa_desativada");
  return c.json({ ok: true });
});
