import { Hono } from "hono";
import type { AppBindings, Env } from "./env";
import { runScheduled } from "./jobs";
import { loadSettings } from "./data";
import { clientKey, sameOrigin } from "./guard";
import { publicRoutes } from "./routes/public";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";

const app = new Hono<AppBindings>();

app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Frame-Options", "DENY");
  if (c.req.path.startsWith("/api/")) {
    c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
  }
});

app.use("/api/*", clientKey, sameOrigin);
app.route("/api", publicRoutes);
app.route("/api/conta", accountRoutes);
app.route("/api/admin", adminRoutes);

app.get("/painel.webmanifest", async (c) => {
  const settings = await loadSettings(c.env.DB);
  const name = `${settings.name} · Painel`.slice(0, 60);
  return c.body(
    JSON.stringify({
      name,
      short_name: "Painel",
      start_url: "/painel",
      scope: "/painel",
      display: "standalone",
      background_color: "#17201B",
      theme_color: "#17201B",
      lang: "pt-BR",
      icons: [
        { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      ],
    }),
    200,
    { "Content-Type": "application/manifest+json", "Cache-Control": "no-cache" },
  );
});

app.get("/img/:key", async (c) => {
  const key = c.req.param("key") ?? "";
  if (!/^[a-z0-9]{24}\.(webp|jpg|png)$/.test(key)) return c.notFound();
  const row = await c.env.DB.prepare("SELECT mime, data FROM images WHERE key = ?1").bind(key).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) return c.notFound();
  const body = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  return new Response(body, {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
});

app.all("/api/*", (c) => c.json({ error: "Não encontrado." }, 404));

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: "Algo deu errado. Tente de novo." }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(_controller: ScheduledController, env: Env, context: ExecutionContext) {
    context.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;
