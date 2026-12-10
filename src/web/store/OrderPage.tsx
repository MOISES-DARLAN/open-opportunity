import { applyAccent } from "../theme";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { formatMoney } from "../../shared/money";
import { whatsappLink } from "../../shared/phone";
import { paymentLabel, statusLabel, statusProgress } from "../../shared/status";
import type { PublicOrder } from "../../shared/types";
import { api } from "../api";
import { ChatIcon, ClockIcon } from "../ui/icons";
import { QrCode } from "../ui/QrCode";

export function OrderPage() {
  const { code = "" } = useParams();
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api
      .get<PublicOrder>(`/api/pedidos/${encodeURIComponent(code)}`)
      .then((data) => {
        setOrder(data);
        setError(null);
        applyAccent(data.accent);
        document.title = `Pedido #${data.code} · ${data.storeName}`;
      })
      .catch((reason: Error) => setError(reason.message));
  }, [code]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (error && !order) {
    return (
      <div className="loading" style={{ flexDirection: "column", gap: 12 }}>
        <span>{error}</span>
        <Link className="btn" to="/">Ir para o cardápio</Link>
      </div>
    );
  }
  if (!order) return <div className="loading">Carregando pedido…</div>;

  const progress = statusProgress[order.status];
  const pageLink = `${window.location.origin}/pedido/${order.code}`;
  const message = `Olá! Quero confirmar meu pedido #${order.code}\n${pageLink}`;
  const waiting = order.status === "aguardando_pagamento";
  const cancelled = order.status === "cancelado";

  const copy = async () => {
    if (!order.pixPayload) return;
    try {
      await navigator.clipboard.writeText(order.pixPayload);
    } catch {
      const area = document.createElement("textarea");
      area.value = order.pixPayload;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <main className="order-page">
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="muted" style={{ fontSize: 13 }}>{order.storeName} · Pedido de {order.firstName}</span>
        <h1 className="display order-code">#{order.code}</h1>
        <span
          className="pill"
          style={{
            alignSelf: "flex-start",
            background: cancelled ? "#fdecea" : waiting ? "var(--warn-soft)" : "var(--ok-soft)",
            color: cancelled ? "var(--danger)" : waiting ? "var(--warn-ink)" : "var(--ok-ink)",
          }}
          aria-live="polite"
        >
          <span className="dot" />
          {statusLabel(order.status, order.fulfillment)}
        </span>
        {cancelled && order.cancelReason && <p className="muted" style={{ margin: 0, fontSize: 14 }}>Motivo: {order.cancelReason}</p>}
      </div>

      {!cancelled && (
        <div className="progress" aria-hidden="true">
          {[1, 2, 3, 4].map((step) => (
            <span key={step} className={step <= progress ? "on" : undefined} />
          ))}
        </div>
      )}

      {order.pixPayload && order.payDeadline && (
        <section className="pay-deadline" aria-label="Prazo de pagamento">
          <span className="icon"><ClockIcon size={22} /></span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <strong style={{ fontSize: 16 }}>Pague até {new Date(order.payDeadline).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h")}</strong>
            <span style={{ fontSize: 13, lineHeight: 1.4, color: "var(--ink-2)" }}>para garantir seu pedido. Depois disso ele é cancelado.</span>
          </span>
        </section>
      )}

      {order.pixPayload && (
        <section className="pix-card" aria-label="Pagamento com Pix">
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <span className="muted" style={{ fontSize: 13 }}>Pague com Pix</span>
            <span className="display" style={{ fontSize: 32 }}>{formatMoney(order.totalCents)}</span>
          </div>
          <QrCode value={order.pixPayload} size={196} label="QR Code do Pix com o valor do pedido" />
          <div className="pix-copy">
            <code>{order.pixPayload}</code>
            <button type="button" className="btn btn-dark" onClick={copy}>{copied ? "Copiado!" : "Copiar"}</button>
          </div>
          <span className="muted" style={{ fontSize: 12, textAlign: "center", lineHeight: 1.4 }}>
            O valor já vem certo no Pix. Depois de pagar, envie o pedido no WhatsApp da loja.
          </span>
        </section>
      )}

      {order.storeWhatsapp && !cancelled && (
        <a className="btn btn-ok btn-lg btn-block" href={whatsappLink(order.storeWhatsapp, message)} target="_blank" rel="noopener noreferrer">
          <ChatIcon /> Enviar pedido no WhatsApp
        </a>
      )}

      <section className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }} aria-label="Resumo do pedido">
        {order.items.map((item, index) => (
          <div key={index} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span>{item.quantity}× {item.name}</span>
              {(item.optionsText || item.note) && (
                <span className="muted" style={{ fontSize: 13 }}>{[item.optionsText, item.note].filter(Boolean).join(" · ")}</span>
              )}
            </span>
            <span style={{ whiteSpace: "nowrap" }}>{formatMoney(item.lineTotalCents)}</span>
          </div>
        ))}
        <div className="totals" style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
          {order.fulfillment === "delivery" ? (
            <div><span>Frete · {order.zoneName}</span><span>{order.deliveryCents === 0 ? "Grátis" : formatMoney(order.deliveryCents)}</span></div>
          ) : (
            <div><span>Retirada na loja</span><span>—</span></div>
          )}
          <div className="grand"><span>Total</span><span>{formatMoney(order.totalCents)}</span></div>
          <div><span>Pagamento</span><span>{paymentLabel(order.payment)}</span></div>
        </div>
      </section>

      <Link to="/" style={{ textAlign: "center", fontSize: 14, fontWeight: 600 }}>Voltar ao cardápio</Link>
    </main>
  );
}
