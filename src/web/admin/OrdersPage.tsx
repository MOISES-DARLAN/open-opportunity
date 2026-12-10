import { useEffect, useState } from "react";
import { formatMoney } from "../../shared/money";
import { formatBrazilPhone, whatsappLink } from "../../shared/phone";
import { nextActionLabel, nextStatusOf, payDeadline, pixLateFor, statusLabel } from "../../shared/status";
import type { AdminOrder, OrderStatus } from "../../shared/types";
import { api } from "../api";
import { BellIcon, ChatIcon, ClockIcon, CloseIcon, PrintIcon } from "../ui/icons";
import { useAdmin } from "./AdminContext";
import { clock, timeAgo } from "./fields";

const columns: { status: OrderStatus; title: string; short: string; empty: string }[] = [
  { status: "aguardando_pagamento", title: "Aguardando pagamento", short: "Pagar", empty: "Nenhum Pix pendente" },
  { status: "confirmado", title: "Confirmados", short: "Novos", empty: "Nada para começar" },
  { status: "em_preparo", title: "Em preparo", short: "Preparo", empty: "Nada no forno" },
  { status: "a_caminho", title: "Saiu ou pronto", short: "Saiu", empty: "Nenhum pedido a caminho" },
];

const autoCancelChoices = [
  { minutes: 0, label: "Nunca" },
  { minutes: 60, label: "1 h" },
  { minutes: 120, label: "2 h" },
  { minutes: 360, label: "6 h" },
];

function reminderText(order: AdminOrder, storeName: string): string {
  const link = `${window.location.origin}/pedido/${order.code}`;
  return `Olá, ${order.customerName.split(" ")[0]}! Seu pedido #${order.code} na ${storeName} ainda está aguardando o Pix de ${formatMoney(order.totalCents)}. Para pagar é só abrir: ${link}`;
}

function paymentTag(order: AdminOrder): string {
  if (order.payment === "pix") return order.paidAt ? "Pix pago" : "Pix";
  const base = order.payment === "cash" ? "Dinheiro" : "Cartão";
  return order.changeForCents ? `${base} · troco p/ ${formatMoney(order.changeForCents)}` : base;
}

export function OrdersPage() {
  const { orders, ordersError, settings, saveSettings, replaceOrder, freshIds, dismissFresh, soundOn, enableSound } = useAdmin();
  const [openId, setOpenId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<OrderStatus | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const today = orders.filter((order) => order.status !== "cancelado");
  const sold = today.filter((order) => order.status !== "aguardando_pagamento").reduce((sum, order) => sum + order.totalCents, 0);
  const finished = orders.filter((order) => order.status === "entregue" || order.status === "cancelado");
  const newest = orders.find((order) => freshIds.has(order.id));
  const opened = orders.find((order) => order.id === openId) ?? null;

  const move = async (order: AdminOrder, status: OrderStatus, reason?: string) => {
    setBusyId(order.id);
    setError(null);
    try {
      replaceOrder(await api.post<AdminOrder>(`/api/admin/pedidos/${order.id}/status`, { status, reason }));
      dismissFresh(order.id);
      return true;
    } catch (reason) {
      setError((reason as Error).message);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const toggleOpen = async () => {
    if (!settings) return;
    try {
      await saveSettings({ closedNow: !settings.closedNow });
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const shownTab = tab ?? columns.find((column) => orders.some((order) => order.status === column.status))?.status ?? "confirmado";

  return (
    <>
      <div className="admin-title">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 className="display">Pedidos de hoje</h1>
          <span className="muted" style={{ fontSize: 14 }}>{today.length} pedidos · {formatMoney(sold)} confirmados</span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {!soundOn && <button className="btn btn-sm" onClick={enableSound}><BellIcon size={16} /> Ligar som de aviso</button>}
          {settings && (
            <>
              <span className="pill" style={settings.closedNow ? { background: "#fdecea", color: "var(--danger)" } : { background: "var(--ok-soft)", color: "var(--ok-ink)" }}>
                <span className="dot" />{settings.closedNow ? "Pedidos pausados" : "Recebendo pedidos"}
              </span>
              <button className="btn btn-sm" onClick={toggleOpen}>{settings.closedNow ? "Voltar a receber" : "Pausar pedidos"}</button>
            </>
          )}
        </div>
      </div>

      {settings && (
        <div className="auto-cancel">
          <span id="cancelar-pix" style={{ fontWeight: 600 }}>Cancelar Pix não pago depois de</span>
          <div className="segmented" role="radiogroup" aria-labelledby="cancelar-pix">
            {autoCancelChoices.map((choice) => (
              <button
                key={choice.minutes}
                role="radio"
                aria-checked={settings.pixAutoCancelMinutes === choice.minutes}
                onClick={() => saveSettings({ pixAutoCancelMinutes: choice.minutes }).catch((reason) => setError((reason as Error).message))}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            {settings.pixAutoCancelMinutes ? "O pedido sai da fila com o motivo “Pix não pago”." : "Pedidos sem pagamento ficam na fila até você cancelar."}
          </span>
        </div>
      )}

      {newest && (
        <div className="alert-bar" role="status">
          <BellIcon />
          <span style={{ flex: 1 }}>
            <strong>Pedido novo #{newest.code}</strong> · {newest.customerName.split(" ")[0]} · {formatMoney(newest.totalCents)} · {timeAgo(newest.createdAt)}
          </span>
          <button onClick={() => setOpenId(newest.id)}>Ver</button>
        </div>
      )}
      {(error || ordersError) && <div className="error-box" role="alert">{error ?? ordersError}</div>}

      <div className="status-tabs" role="tablist" aria-label="Situação dos pedidos">
        {columns.map((column) => {
          const count = orders.filter((order) => order.status === column.status).length;
          return (
            <button key={column.status} role="tab" aria-selected={shownTab === column.status} onClick={() => setTab(column.status)}>
              <span>{column.short}</span>
              <strong className={count ? "has" : undefined}>{count}</strong>
            </button>
          );
        })}
      </div>

      <div className="board-scroll">
        <div className="board">
          {columns.map((column) => {
            const list = orders.filter((order) => order.status === column.status).sort((a, b) => a.createdAt - b.createdAt);
            return (
              <section key={column.status} className={shownTab === column.status ? "column current" : "column"} aria-label={column.title}>
                <h2>{column.title}<span>{list.length}</span></h2>
                {list.length === 0 && <div className="empty-column">{column.empty}</div>}
                {list.map((order) => {
                  const action = nextActionLabel(order.status, order.fulfillment);
                  const next = nextStatusOf(order.status);
                  const late = pixLateFor(order, now);
                  const deadline = late !== null && settings ? payDeadline(order.createdAt, settings.pixAutoCancelMinutes) : null;
                  return (
                    <article key={order.id} className={`order-card${freshIds.has(order.id) ? " fresh" : ""}${late !== null ? " late" : ""}`}>
                      {late !== null && (
                        <div className="late-head"><ClockIcon size={16} />Pix atrasado · {late} min</div>
                      )}
                      <div className="row">
                        <button className="btn-ghost" style={{ border: 0, background: "none", padding: 0, fontWeight: 700, fontSize: 15 }} onClick={() => { setOpenId(order.id); dismissFresh(order.id); }}>
                          #{order.code}
                        </button>
                        <span className="muted" style={{ fontSize: 13 }}>{clock(order.createdAt)}</span>
                      </div>
                      <span>{order.customerName} · {order.fulfillment === "delivery" ? `Entrega · ${order.zoneName}` : "Retirada"}</span>
                      <span className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</span>
                      <div className="row">
                        <strong>{formatMoney(order.totalCents)}</strong>
                        {deadline ? (
                          <span className="muted" style={{ fontSize: 12 }}>Cancela às {clock(deadline)}</span>
                        ) : (
                          <span className="tag" style={order.paidAt ? { background: "var(--ok-soft)", color: "var(--ok-ink)" } : undefined}>{paymentTag(order)}</span>
                        )}
                      </div>
                      {late !== null && order.customerPhone && settings && (
                        <a className="btn btn-sm btn-primary" href={whatsappLink(order.customerPhone, reminderText(order, settings.name))} target="_blank" rel="noopener noreferrer">
                          <ChatIcon size={16} /> Lembrar no WhatsApp
                        </a>
                      )}
                      {action && next && (
                        <button
                          className={`btn btn-sm${order.status === "aguardando_pagamento" && late === null ? " btn-ok" : ""}`}
                          disabled={busyId === order.id}
                          onClick={() => move(order, next)}
                        >
                          {action}
                        </button>
                      )}
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>

      {finished.length > 0 && (
        <section className="panel" aria-label="Finalizados">
          <h2>Finalizados</h2>
          <table className="table">
            <thead>
              <tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>Total</th></tr>
            </thead>
            <tbody>
              {finished.map((order) => (
                <tr key={order.id}>
                  <td><button style={{ border: 0, background: "none", padding: 0, fontWeight: 600, textDecoration: "underline" }} onClick={() => setOpenId(order.id)}>#{order.code}</button></td>
                  <td>{order.customerName}</td>
                  <td>{statusLabel(order.status, order.fulfillment)}</td>
                  <td>{formatMoney(order.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {opened && <OrderDialog order={opened} busy={busyId === opened.id} onClose={() => setOpenId(null)} onMove={move} />}
    </>
  );
}

function OrderDialog({ order, busy, onClose, onMove }: {
  order: AdminOrder;
  busy: boolean;
  onClose: () => void;
  onMove: (order: AdminOrder, status: OrderStatus, reason?: string) => Promise<boolean>;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const action = nextActionLabel(order.status, order.fulfillment);
  const next = nextStatusOf(order.status);
  const final = order.status === "entregue" || order.status === "cancelado";
  const greeting = `Olá, ${order.customerName.split(" ")[0]}! Aqui é da loja, sobre o seu pedido #${order.code}.`;

  return (
    <div className="dialog-backdrop" onKeyDown={(event) => event.key === "Escape" && onClose()} onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="pedido-titulo">
        <div className="dialog-head">
          <div>
            <h2 id="pedido-titulo" className="display" style={{ fontSize: 24 }}>Pedido #{order.code}</h2>
            <span className="muted" style={{ fontSize: 13 }}>{new Date(order.createdAt).toLocaleString("pt-BR")} · {statusLabel(order.status, order.fulfillment)}</span>
          </div>
          <button className="icon-btn" style={{ background: "var(--panel-ground)" }} aria-label="Fechar" onClick={onClose}><CloseIcon /></button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
          <strong>{order.customerName}</strong>
          {order.customerPhone && <span>{formatBrazilPhone(order.customerPhone)}</span>}
          {order.fulfillment === "delivery" ? <span>{order.address} · {order.zoneName}</span> : <span>Retirada na loja</span>}
        </div>

        <div className="card" style={{ padding: "4px 14px" }}>
          {order.items.map((item, index) => (
            <div key={index} className="line-item">
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontWeight: 600 }}>{item.quantity}× {item.name}</span>
                {item.optionsText && <span className="muted" style={{ fontSize: 13 }}>{item.optionsText}</span>}
                {item.note && <span style={{ fontSize: 13, color: "var(--warn-ink)" }}>Obs.: {item.note}</span>}
              </span>
              <span>{formatMoney(item.lineTotalCents)}</span>
            </div>
          ))}
        </div>

        <div className="totals">
          <div><span>Subtotal</span><span>{formatMoney(order.subtotalCents)}</span></div>
          {order.fulfillment === "delivery" && <div><span>Frete</span><span>{formatMoney(order.deliveryCents)}</span></div>}
          <div className="grand"><span>Total</span><span>{formatMoney(order.totalCents)}</span></div>
          <div><span>Pagamento</span><span>{paymentTag(order)}</span></div>
        </div>

        {order.status === "cancelado" && <div className="error-box">Cancelado: {order.cancelReason}</div>}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {order.customerPhone && (
            <a className="btn btn-sm" href={whatsappLink(order.customerPhone, greeting)} target="_blank" rel="noopener noreferrer"><ChatIcon size={16} /> Conversar no WhatsApp</a>
          )}
          <a className="btn btn-sm" href={`/painel/imprimir/${order.id}`} target="_blank" rel="noopener"><PrintIcon size={16} /> Imprimir</a>
          {!final && !cancelling && <button className="btn btn-sm" style={{ color: "var(--danger)" }} onClick={() => setCancelling(true)}>Cancelar pedido</button>}
        </div>

        {cancelling && (
          <form
            style={{ display: "flex", flexDirection: "column", gap: 10 }}
            onSubmit={async (event) => {
              event.preventDefault();
              if (await onMove(order, "cancelado", reason.trim())) setCancelling(false);
            }}
          >
            <label className="field">
              Motivo do cancelamento
              <input className="input" required maxLength={200} autoFocus value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex.: produto acabou" />
              <span className="hint">A cliente vê este motivo na página do pedido.</span>
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setCancelling(false)}>Voltar</button>
              <button className="btn btn-sm" style={{ background: "var(--danger)", borderColor: "var(--danger)", color: "#fff" }} disabled={busy}>Confirmar cancelamento</button>
            </div>
          </form>
        )}

        {action && next && !cancelling && (
          <button className={`btn btn-lg${order.status === "aguardando_pagamento" ? " btn-ok" : " btn-dark"}`} disabled={busy} onClick={() => onMove(order, next)}>
            {action}
          </button>
        )}
      </div>
    </div>
  );
}
