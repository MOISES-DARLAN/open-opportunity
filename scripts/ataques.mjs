const base = process.argv[2] ?? "http://127.0.0.1:8787";
const setupCode = process.argv[3] ?? "codigo-local-de-teste";
let cookie = "";
let failures = 0;
let ipCounter = 1;

function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`${ok ? "OK  " : "FALHOU"} ${name}${ok ? "" : ` → ${JSON.stringify(detail).slice(0, 300)}`}`);
}

async function raw(method, path, { body, headers = {}, withCookie = true, contentType = "application/json", ip } = {}) {
  const all = { "X-Requested-With": "cardapio", "CF-Connecting-IP": ip ?? `10.0.${Math.floor(ipCounter / 250)}.${ipCounter++ % 250}`, ...headers };
  if (body !== undefined && contentType) all["Content-Type"] = contentType;
  if (withCookie && cookie) all.Cookie = cookie;
  const response = await fetch(base + path, { method, headers: all, body: body === undefined ? undefined : contentType === "application/json" ? JSON.stringify(body) : body });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie && setCookie.includes("__Host-sessao=") && !setCookie.includes("__Host-sessao=;")) cookie = setCookie.split(";")[0];
  const text = await response.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: response.status, data, headers: response.headers, setCookie };
}

const call = (method, path, body, options = {}) => raw(method, path, { ...options, body });

let r = await call("GET", "/api/conta/setup");
if (r.data.needsSetup) {
  r = await call("POST", "/api/conta/setup", { code: setupCode, email: "dona@exemplo.com", password: "senha-de-teste-123" });
  check("conta criada", r.status === 201 || r.status === 200, r);
} else {
  r = await call("POST", "/api/conta/entrar", { email: "dona@exemplo.com", password: "senha-de-teste-123" });
  check("login", r.status === 200, r);
}

const cookieFlags = r.setCookie ?? "";
check("cookie da sessão é HttpOnly, Secure, SameSite=Strict e __Host-", /HttpOnly/i.test(cookieFlags) && /Secure/i.test(cookieFlags) && /SameSite=Strict/i.test(cookieFlags) && cookieFlags.startsWith("__Host-sessao="), cookieFlags);

r = await call("POST", "/api/conta/setup", { code: setupCode, email: "intruso@exemplo.com", password: "senha-de-teste-123" });
check("não dá para criar segunda conta com o código", r.status >= 400, r);

await call("PUT", "/api/admin/configuracoes", {
  name: "Loja Teste",
  whatsapp: "11987654321",
  pixKeyType: "email",
  pixKey: "pix@exemplo.com",
  pixName: "Loja Teste",
  pixCity: "São Paulo",
  minOrderCents: 1000,
  closedNow: false,
  deliveryEnabled: true,
  pickupEnabled: true,
  payOnDeliveryCash: true,
  payOnDeliveryCard: true,
});
await call("PUT", "/api/admin/horarios", [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: "00:00", closes: "23:59" })));
r = await call("PUT", "/api/admin/zonas", [
  { name: "Centro", feeCents: 500, active: true },
  { name: "Longe", feeCents: 900, active: false },
]);
const activeZone = r.data.find((zone) => zone.active).id;
const inactiveZone = r.data.find((zone) => !zone.active).id;

r = await call("POST", "/api/admin/categorias", { name: "Ataque <script>alert(1)</script>" });
const categoryId = r.data.categories.at(-1).id;
r = await call("POST", "/api/admin/grupos", {
  name: "Sabor",
  minSelect: 1,
  maxSelect: 1,
  allowRepeat: false,
  options: [
    { name: "Ninho", priceCents: 0, available: true },
    { name: "Acabou", priceCents: 0, available: false },
  ],
});
const flavorGroup = r.data.menu.groups.find((group) => group.id === r.data.id);
r = await call("POST", "/api/admin/grupos", {
  name: "Extras",
  minSelect: 0,
  maxSelect: 2,
  allowRepeat: true,
  options: [{ name: "Morango", priceCents: 300, available: true }],
});
const extrasGroup = r.data.menu.groups.find((group) => group.id === r.data.id);
r = await call("POST", "/api/admin/grupos", {
  name: "Outro produto",
  minSelect: 0,
  maxSelect: 1,
  allowRepeat: false,
  options: [{ name: "Não pertence", priceCents: 0, available: true }],
});
const foreignGroup = r.data.menu.groups.find((group) => group.id === r.data.id);

const ninho = flavorGroup.options.find((option) => option.name === "Ninho").id;
const soldOutOption = flavorGroup.options.find((option) => option.name === "Acabou").id;
const morango = extrasGroup.options[0].id;
const foreignOption = foreignGroup.options[0].id;

await call("POST", "/api/admin/produtos", { categoryId, name: "Bolo", description: "", priceCents: 1400, imageKey: null, available: true, optionGroupIds: [flavorGroup.id, extrasGroup.id] });
await call("POST", "/api/admin/produtos", { categoryId, name: "Esgotado", description: "", priceCents: 500, imageKey: null, available: false, optionGroupIds: [] });
r = await call("GET", "/api/admin/cardapio");
const cake = r.data.products.find((product) => product.name === "Bolo").id;
const soldOut = r.data.products.find((product) => product.name === "Esgotado").id;

let phoneCounter = 10000000;
const order = (changes = {}, item = {}) => ({
  customerName: "Cliente Teste",
  customerPhone: `119${phoneCounter++}`,
  fulfillment: "delivery",
  address: "Rua A, 1",
  zoneId: activeZone,
  payment: "pix",
  changeForCents: null,
  items: [{ productId: cake, quantity: 1, options: [{ optionId: ninho, quantity: 1 }], note: "", ...item }],
  ...changes,
});

r = await call("POST", "/api/pedidos", order({ totalCents: 1, subtotalCents: 1 }, { priceCents: 1, unitPriceCents: 1 }));
check("pedido normal aceito", r.status === 201, r);
const goodCode = r.data.code;
r = await call("GET", `/api/pedidos/${goodCode}`);
check("preço mandado pelo navegador é ignorado (total = 14 + 5 de frete)", r.data.totalCents === 1900, r.data);
check("Pix gerado com o valor do servidor", typeof r.data.pixPayload === "string" && r.data.pixPayload.includes("540519.00"), r.data.pixPayload);
check("página pública do pedido não mostra telefone nem endereço", !JSON.stringify(r.data).includes("Rua A") && !JSON.stringify(r.data).includes("11910000000"), r.data);

r = await call("POST", "/api/pedidos", order({}, { productId: soldOut, options: [] }));
check("produto esgotado recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { productId: 999999, options: [] }));
check("produto inexistente recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [] }));
check("sem escolher o sabor obrigatório: recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [{ optionId: soldOutOption, quantity: 1 }] }));
check("opção esgotada recusada", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [{ optionId: ninho, quantity: 1 }, { optionId: foreignOption, quantity: 1 }] }));
check("opção de outro produto recusada", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [{ optionId: ninho, quantity: 2 }] }));
check("sabor escolhido 2 vezes num grupo de 1: recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [{ optionId: ninho, quantity: 1 }, { optionId: morango, quantity: 3 }] }));
check("adicionais acima do limite recusados", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { options: [{ optionId: ninho, quantity: 1 }, { optionId: morango, quantity: 1 }, { optionId: morango, quantity: 1 }] }));
check("mesma opção mandada em linhas separadas: recusada", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({}, { quantity: 0 }));
check("quantidade zero recusada", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({}, { quantity: -3 }));
check("quantidade negativa recusada", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({}, { quantity: 1.5 }));
check("quantidade quebrada recusada", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({}, { quantity: 100000 }));
check("quantidade absurda recusada", r.status === 400 || r.status === 409, r);
r = await call("POST", "/api/pedidos", order({ zoneId: inactiveZone }));
check("bairro desligado recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({ zoneId: 999999 }));
check("bairro inexistente recusado", r.status === 409, r);
r = await call("POST", "/api/pedidos", order({ zoneId: null }));
check("entrega sem bairro recusada", r.status === 409 || r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ fulfillment: "pickup", zoneId: activeZone }));
check("retirada não cobra frete", r.status === 201, r);
if (r.status === 201) {
  const pickup = await call("GET", `/api/pedidos/${r.data.code}`);
  check("retirada com total sem frete", pickup.data.totalCents === 1400 && pickup.data.deliveryCents === 0, pickup.data);
}
r = await call("POST", "/api/pedidos", order({ payment: "cash", changeForCents: 500 }));
check("troco menor que o total recusado", r.status === 409 || r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ payment: "boleto" }));
check("forma de pagamento inventada recusada", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ website: "http://spam" }));
check("robô que preenche o campo escondido: recusado", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ customerName: "x".repeat(5000) }));
check("nome gigante recusado", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ items: Array.from({ length: 200 }, () => ({ productId: cake, quantity: 1, options: [{ optionId: ninho, quantity: 1 }], note: "" })) }));
check("carrinho com 200 linhas recusado", r.status === 400, r);
r = await call("POST", "/api/pedidos", order({ customerPhone: "123" }));
check("telefone inválido recusado", r.status === 400, r);
r = await raw("POST", "/api/pedidos", { body: "{não é json", contentType: "application/json" });
check("JSON quebrado recusado sem erro 500", r.status === 400, r);

await call("POST", "/api/admin/produtos", { categoryId, name: "Bala", description: "", priceCents: 100, imageKey: null, available: true, optionGroupIds: [] });
r = await call("GET", "/api/admin/cardapio");
const candy = r.data.products.find((product) => product.name === "Bala").id;
r = await call("POST", "/api/pedidos", order({}, { productId: candy, options: [] }));
check("pedido abaixo do mínimo recusado", r.status === 409, r);

await call("PUT", "/api/admin/configuracoes", { closedNow: true });
r = await call("POST", "/api/pedidos", order());
check("loja pausada não recebe pedido", r.status === 409, r);
await call("PUT", "/api/admin/configuracoes", { closedNow: false });

await call("PUT", "/api/admin/configuracoes", { pixKey: "" });
r = await call("POST", "/api/pedidos", order());
check("Pix sem chave configurada: recusado", r.status === 409, r);
await call("PUT", "/api/admin/configuracoes", { pixKey: "pix@exemplo.com" });

for (const code of ["' OR 1=1 --", "../../etc", "AAAAAA", "%00"]) {
  r = await raw("GET", `/api/pedidos/${encodeURIComponent(code)}`);
  check(`código falso "${code}" não acha pedido`, r.status === 404 || r.status === 400, r);
}

const savedCookie = cookie;
cookie = "";
for (const [method, path] of [
  ["GET", "/api/admin/pedidos"],
  ["GET", "/api/admin/backup"],
  ["PUT", "/api/admin/configuracoes"],
  ["POST", "/api/admin/clientes/apagar"],
  ["GET", "/api/conta/sessoes"],
  ["PUT", "/api/admin/dias-especiais"],
  ["GET", "/api/admin/avisos"],
  ["POST", "/api/admin/avisos"],
  ["POST", "/api/admin/avisos/teste"],
  ["GET", "/api/admin/cardapio/planilha"],
  ["POST", "/api/admin/cardapio/importar"],
  ["POST", "/api/admin/cardapio/desfazer"],
]) {
  r = await call(method, path, method === "GET" ? undefined : {});
  check(`sem login: ${method} ${path} bloqueado`, r.status === 401, r);
}
cookie = "__Host-sessao=token-inventado";
r = await call("GET", "/api/admin/pedidos");
check("sessão inventada bloqueada", r.status === 401, r);
cookie = savedCookie;

r = await raw("PUT", "/api/admin/configuracoes", { body: { name: "Hackeada" }, headers: { "X-Requested-With": "" } });
check("sem o cabeçalho anti-CSRF: bloqueado", r.status === 403, r);
r = await raw("PUT", "/api/admin/configuracoes", { body: { name: "Hackeada" }, headers: { Origin: "https://site-malicioso.com" } });
check("vindo de outro site: bloqueado", r.status === 403, r);
r = await raw("POST", "/api/pedidos", { body: "customerName=x", contentType: "application/x-www-form-urlencoded", headers: { "X-Requested-With": "" } });
check("formulário de outro site não cria pedido", r.status === 403, r);

r = await call("GET", "/api/admin/pedidos");
const adminOrder = r.data.find((item) => item.code === goodCode);
r = await call("POST", `/api/admin/pedidos/${adminOrder.id}/status`, { status: "entregue" });
check("pular etapas do pedido: recusado", r.status === 409 || r.status === 400, r);
r = await call("POST", `/api/admin/pedidos/${adminOrder.id}/status`, { status: "cancelado" });
check("cancelar sem motivo: recusado", r.status === 409 || r.status === 400, r);
r = await call("POST", `/api/admin/pedidos/${adminOrder.id}/status`, { status: "cancelado", reason: "teste" });
check("cancelar com motivo: aceito", r.status === 200, r);
r = await call("POST", `/api/admin/pedidos/${adminOrder.id}/status`, { status: "confirmado" });
check("pedido cancelado não volta", r.status === 409 || r.status === 400, r);

r = await raw("POST", "/api/admin/imagens", { body: new TextEncoder().encode("<?php system($_GET['c']); ?>"), contentType: "image/png" });
check("arquivo que não é imagem recusado", r.status === 415, r);
r = await raw("POST", "/api/admin/imagens", { body: new TextEncoder().encode("<svg onload=alert(1)>"), contentType: "image/svg+xml" });
check("SVG (pode ter script) recusado", r.status === 415, r);
r = await raw("POST", "/api/admin/imagens", { body: new Uint8Array(1_600_000).fill(0xff), contentType: "image/jpeg" });
check("imagem acima de 1,5 MB recusada", r.status === 413, r);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
r = await raw("POST", "/api/admin/imagens", { body: png, contentType: "image/png" });
check("PNG verdadeiro aceito", r.status === 201, r);
const stored = await raw("GET", `/img/${r.data.key}`);
check("foto volta igual do banco, com tipo certo e sem script", stored.status === 200 && stored.headers.get("content-type") === "image/png" && (stored.headers.get("content-security-policy") ?? "").includes("default-src 'none'"), stored.status);
r = await raw("GET", "/img/..%2f..%2fwrangler.jsonc");
check("caminho maluco em /img não vaza arquivo", r.status === 404 || r.status === 400, r);
r = await call("PUT", "/api/admin/produtos/1", { categoryId, name: "x", description: "", priceCents: 100, imageKey: "../../segredo.webp", available: true, optionGroupIds: [] });
check("nome de foto inventado recusado", r.status === 400, r);

r = await raw("GET", "/");
const csp = r.headers.get("content-security-policy") ?? "";
check("página tem CSP sem scripts de fora", csp.includes("script-src 'self'") && !csp.includes("unsafe-eval"), csp);
check("página não abre dentro de iframe", (r.headers.get("x-frame-options") ?? "").toUpperCase() === "DENY" || csp.includes("frame-ancestors 'none'"), r.headers.get("x-frame-options"));
r = await raw("GET", "/api/loja");
check("API manda nosniff", r.headers.get("x-content-type-options") === "nosniff", [...r.headers]);
check("API pública não mostra a chave Pix", !JSON.stringify(r.data).includes("pix@exemplo.com"), r.data);

r = await call("GET", "/api/admin/backup");
check("backup sem senhas nem sessões", !JSON.stringify(r.data).includes("pbkdf2") && !("users" in r.data) && !("sessions" in r.data), Object.keys(r.data));

const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
r = await call("PUT", "/api/admin/dias-especiais", [{ day: "2026-02-30", closed: true, opens: "", closes: "", note: "" }]);
check("data que não existe: recusada", r.status === 400, r);
r = await call("PUT", "/api/admin/dias-especiais", [{ day: localDay, closed: false, opens: "10:00", closes: "10:00", note: "" }]);
check("horário especial abrindo e fechando na mesma hora: recusado", r.status === 400, r);
r = await call("PUT", "/api/admin/dias-especiais", [{ day: localDay, closed: true, opens: "", closes: "", note: "Feriado <b>teste</b>" }]);
check("dia fechado salvo", r.status === 200 && r.data.length === 1, r);
r = await call("GET", "/api/loja");
check("loja mostra fechado no feriado", r.data.status.open === false && r.data.status.holiday === true, r.data.status);
r = await call("POST", "/api/pedidos", order());
check("feriado: pedido recusado", r.status === 409, r);
r = await call("PUT", "/api/admin/dias-especiais", []);
check("tirar o feriado volta a abrir", r.status === 200, r);

const fakeKey = Buffer.alloc(65, 4).toString("base64url");
const fakeAuth = Buffer.alloc(16, 1).toString("base64url");
r = await call("POST", "/api/admin/avisos", { endpoint: "http://push.exemplo.com/x", keys: { p256dh: fakeKey, auth: fakeAuth }, label: "x" });
check("aviso para endereço sem https: recusado", r.status === 400, r);
r = await call("POST", "/api/admin/avisos", { endpoint: "https://push.exemplo.com/x", keys: { p256dh: "curta", auth: fakeAuth }, label: "x" });
check("aviso com chave quebrada: recusado", r.status === 400, r);
r = await call("POST", "/api/admin/avisos/teste", { endpoint: "https://push.de-outra-pessoa.com/x" });
check("teste de aviso para aparelho de fora: recusado", r.status === 409, r);
r = await call("GET", "/api/admin/avisos");
check("chave pública de aviso disponível para a dona", typeof r.data.publicKey === "string" && r.data.publicKey.length > 80, r.data);
r = await call("GET", "/api/admin/backup");
check("backup não leva a chave secreta dos avisos", !JSON.stringify(r.data).includes("privateJwk") && !("app_keys" in r.data), Object.keys(r.data));
r = await call("GET", "/api/loja");
check("loja pública não leva chave de aviso", !JSON.stringify(r.data).includes("privateJwk"), "");

const rowsFor = (names) => names.map((name) => ({ category: "Planilha", name, description: "", priceCents: 1000, available: true }));
r = await call("POST", "/api/admin/cardapio/importar", { mode: "somar", rows: rowsFor(Array.from({ length: 501 }, (_, i) => `P${i}`)) });
check("planilha com mais de 500 produtos: recusada", r.status === 400, r);
r = await call("POST", "/api/admin/cardapio/importar", { mode: "somar", rows: rowsFor(["Bolo", "bolo"]) });
check("planilha com produto repetido: recusada", r.status === 400, r);
r = await call("POST", "/api/admin/cardapio/importar", { mode: "somar", rows: [{ category: "Planilha", name: "Bolo", description: "", priceCents: -5, available: true }] });
check("preço negativo pela planilha: recusado", r.status === 400, r);
const before = (await call("GET", "/api/admin/cardapio")).data.products.length;
r = await call("POST", "/api/admin/cardapio/importar", { mode: "somar", rows: rowsFor(["=HYPERLINK(\"http://x\")", "Bolo de planilha"]) });
check("planilha somada", r.status === 200 && r.data.created === 2 && r.data.menu.products.length === before + 2, r.data);
r = await raw("GET", "/api/admin/cardapio/planilha");
check("exportar não deixa fórmula ativa", typeof r.data === "string" && r.data.includes("'=HYPERLINK") && !/(^|;)=HYPERLINK/m.test(r.data), String(r.data).slice(0, 200));
r = await call("POST", "/api/admin/cardapio/importar", { mode: "trocar", rows: rowsFor(["Só este"]) });
check("trocar o cardápio deixa só a planilha", r.status === 200 && r.data.menu.products.length === 1, r.data.menu?.products?.length);
r = await call("POST", "/api/admin/cardapio/desfazer", {});
check("desfazer volta o cardápio de antes", r.status === 200 && r.data.products.length === before + 2, r.data.products?.length);
r = await call("POST", "/api/admin/cardapio/desfazer", {});
check("desfazer duas vezes: nada para desfazer", r.status === 404, r);
r = await call("POST", "/api/admin/cardapio/importar", {
  mode: "somar",
  rows: [
    { category: "Salgados Novos", name: "Coxinha", description: "", priceCents: 700, available: true },
    { category: "salgados novos", name: "Esfiha", description: "", priceCents: 600, available: true },
  ],
});
check("categoria nova escrita com maiúscula diferente: vira uma só", r.status === 200 && r.data.menu.categories.filter((cat) => cat.name.toLowerCase() === "salgados novos").length === 1, r.data);
r = await call("POST", "/api/admin/cardapio/desfazer", {});

const fixedIp = "10.99.99.99";
let blocked = false;
for (let index = 0; index < 25; index++) {
  r = await raw("POST", "/api/conta/entrar", { body: { email: "dona@exemplo.com", password: `errada-${index}` }, ip: fixedIp, withCookie: false });
  if (r.status === 429) {
    blocked = true;
    break;
  }
}
check("muitas senhas erradas: bloqueia por um tempo", blocked, r);
r = await raw("POST", "/api/conta/entrar", { body: { email: "dona@exemplo.com", password: "senha-de-teste-123" }, ip: "10.98.1.1", withCookie: false });
check("quem errou de outro aparelho não trava a dona", r.status === 200, r);
blocked = false;
for (let index = 0; index < 220; index++) {
  r = await raw("POST", "/api/conta/entrar", { body: { email: "dona@exemplo.com", password: `errada-${index}` }, ip: `10.96.${Math.floor(index / 5)}.${index % 5}`, withCookie: false });
  if (r.status === 429) {
    blocked = true;
    break;
  }
}
check("ataque de muitos IPs no mesmo e-mail: bloqueia", blocked, r);

blocked = false;
for (let index = 0; index < 30; index++) {
  r = await raw("POST", "/api/pedidos", { body: order(), ip: "10.97.1.1" });
  if (r.status === 429) {
    blocked = true;
    break;
  }
}
check("enxurrada de pedidos do mesmo IP: bloqueia", blocked, r);
blocked = false;
const samePhone = "11955550000";
for (let index = 0; index < 10; index++) {
  r = await call("POST", "/api/pedidos", order({ customerPhone: samePhone }));
  if (r.status === 429) {
    blocked = true;
    break;
  }
}
check("enxurrada de pedidos do mesmo telefone: bloqueia", blocked, r);

console.log(failures ? `\n${failures} falha(s)` : "\nTudo certo");
process.exit(failures ? 1 : 0);
