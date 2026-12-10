const base = process.argv[2] ?? "http://127.0.0.1:8787";
let cookie = "";

async function call(method, path, body, extra = {}) {
  const headers = { "X-Requested-With": "cardapio", ...(extra.headers ?? {}) };
  if (body !== undefined && !(body instanceof Uint8Array)) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.slice(0, 120);
  }
  return { status: response.status, data };
}

function check(label, condition, detail) {
  console.log(`${condition ? "OK  " : "FALHOU"} ${label}${condition ? "" : " → " + JSON.stringify(detail).slice(0, 300)}`);
  if (!condition) process.exitCode = 1;
}

let r = await call("GET", "/api/conta/setup");
check("setup pendente", r.data.needsSetup === true && r.data.hasSetupCode === true, r);

r = await call("POST", "/api/conta/setup", { code: "errado", checkOnly: true });
check("código errado recusado", r.status === 403, r);

r = await call("POST", "/api/conta/setup", { code: "codigo-local-de-teste", checkOnly: true });
check("código certo aceito", r.status === 200, r);

r = await call("POST", "/api/conta/setup", { code: "codigo-local-de-teste", email: "dona@exemplo.com", password: "curta" });
check("senha curta recusada", r.status === 400, r);

r = await call("POST", "/api/conta/setup", { code: "codigo-local-de-teste", email: "dona@exemplo.com", password: "senha-de-teste-123" });
check("conta criada", r.status === 201 && cookie.startsWith("__Host-sessao="), r);

r = await call("POST", "/api/conta/setup", { code: "codigo-local-de-teste", email: "outra@exemplo.com", password: "senha-de-teste-123" });
check("segunda instalação bloqueada", r.status === 403, r);

r = await call("PUT", "/api/admin/configuracoes", { pixKeyType: "cpf", pixKey: "123" });
check("chave Pix inválida recusada", r.status === 400, r);

r = await call("PUT", "/api/admin/configuracoes", {
  name: "Doce Quintal",
  whatsapp: "(11) 98765-4321",
  pixKeyType: "email",
  pixKey: "pix@docequintal.com",
  pixName: "Doce Quintal",
  pixCity: "São Paulo",
  minOrderCents: 2000,
});
check("configurações salvas", r.status === 200 && r.data.pixReady && r.data.whatsapp === "5511987654321", r);

const allDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: "00:00", closes: "23:59" }));
r = await call("PUT", "/api/admin/horarios", allDay);
check("horários salvos", r.status === 200 && r.data.length === 7, r);

r = await call("PUT", "/api/admin/zonas", [{ name: "Centro", feeCents: 500, active: true }]);
check("bairros salvos", r.status === 200, r);
const zoneId = r.data[0].id;

r = await call("POST", "/api/admin/categorias", { name: "Bolos" });
const categoryId = r.data.categories[0].id;
check("categoria criada", r.status === 201, r);

r = await call("POST", "/api/admin/grupos", {
  name: "Sabor",
  minSelect: 1,
  maxSelect: 1,
  allowRepeat: false,
  options: [{ name: "Ninho", priceCents: 0, available: true }, { name: "Brigadeiro", priceCents: 0, available: true }],
});
check("grupo criado", r.status === 201, r);
const groupId = r.data.id;
const optionId = r.data.menu.groups[0].options[0].id;

r = await call("POST", "/api/admin/produtos", {
  categoryId,
  name: "Bolo de pote",
  description: "Pote de 250 ml",
  priceCents: 1400,
  imageKey: null,
  available: true,
  optionGroupIds: [groupId],
});
check("produto criado", r.status === 201 && r.data.products[0].optionGroupIds[0] === groupId, r);
const productId = r.data.products[0].id;

const savedCookie = cookie;
cookie = "";

r = await call("GET", "/api/admin/pedidos");
check("painel sem login bloqueado", r.status === 401, r);

r = await call("GET", "/api/loja");
check("loja pública", r.status === 200 && r.data.status.open && r.data.settings.pixEnabled && !("pixKey" in r.data.settings), r);

const order = {
  customerName: "Ana Souza",
  customerPhone: "(11) 91234-5678",
  fulfillment: "delivery",
  address: "Rua das Flores, 120",
  zoneId,
  payment: "pix",
  changeForCents: null,
  items: [{ productId, quantity: 2, options: [{ optionId, quantity: 1 }], note: "" }],
};

r = await call("POST", "/api/pedidos", { ...order, items: [{ ...order.items[0], options: [] }] });
check("sabor obrigatório cobrado", r.status === 409, r);

r = await call("POST", "/api/pedidos", order, { headers: { "X-Requested-With": "" } });
check("sem cabeçalho anti-CSRF recusado", r.status === 403, r);

r = await call("POST", "/api/pedidos", { ...order, totalCents: 1 });
check("pedido criado (total do navegador ignorado)", r.status === 201 && /^[2-9A-Z]{6}$/.test(r.data.code), r);
const code = r.data.code;

r = await call("GET", `/api/pedidos/${code}`);
check(
  "página do pedido com Pix no valor certo",
  r.status === 200 && r.data.totalCents === 3300 && r.data.pixPayload.includes("540533.00") && !("customerPhone" in r.data),
  r,
);

r = await call("GET", "/api/pedidos/ZZZZZZ");
check("código inexistente", r.status === 404, r);

cookie = savedCookie;
r = await call("GET", "/api/admin/pedidos");
check("painel lista o pedido", r.status === 200 && r.data[0].code === code && r.data[0].customerPhone === "5511912345678", r);
const orderId = r.data[0].id;

r = await call("POST", `/api/admin/pedidos/${orderId}/status`, { status: "entregue" });
check("pular etapa recusado", r.status === 409, r);

r = await call("POST", `/api/admin/pedidos/${orderId}/status`, { status: "confirmado" });
check("marcado como pago", r.status === 200 && r.data.status === "confirmado" && r.data.paidAt, r);

r = await call("GET", `/api/pedidos/${code}`);
check("Pix some depois de pago", r.data.pixPayload === null && r.data.status === "confirmado", r);

r = await call("POST", `/api/admin/pedidos/${orderId}/status`, { status: "cancelado" });
check("cancelar exige motivo", r.status === 400, r);

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
r = await call("POST", "/api/admin/imagens", png, { headers: { "Content-Type": "image/png" } });
check("imagem aceita", r.status === 201 && /\.png$/.test(r.data.key), r);
const imageKey = r.data.key;

r = await call("POST", "/api/admin/imagens", new TextEncoder().encode("<script>alert(1)</script>"), { headers: { "Content-Type": "image/png" } });
check("arquivo falso recusado", r.status === 415, r);

const image = await fetch(`${base}/img/${imageKey}`);
check("imagem servida", image.status === 200 && image.headers.get("content-type") === "image/png", image.status);

r = await call("GET", "/api/admin/resumo");
check("resumo do dia", r.status === 200 && r.data.orders === 1 && r.data.totalCents === 3300, r);

r = await call("GET", "/api/admin/backup");
check("backup sem senhas", r.status === 200 && !("users" in r.data) && !("sessions" in r.data), r);

r = await call("POST", "/api/conta/sair");
r = await call("GET", "/api/admin/pedidos");
check("saiu da conta", r.status === 401, r);

r = await call("POST", "/api/conta/entrar", { email: "dona@exemplo.com", password: "errada-errada" });
check("senha errada recusada", r.status === 401, r);

r = await call("POST", "/api/conta/entrar", { email: "dona@exemplo.com", password: "senha-de-teste-123" });
check("login ok", r.status === 200, r);
