import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { formatMoney } from "../../shared/money";
import { formatBrazilPhone } from "../../shared/phone";
import { paymentLabel } from "../../shared/status";
import type { AdminOrder } from "../../shared/types";
import { api } from "../api";
import { useAdmin } from "./AdminContext";

export function PrintPage() {
  const { id } = useParams();
  const { settings } = useAdmin();
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<AdminOrder>(`/api/admin/pedidos/${id}`).then(setOrder).catch((reason: Error) => setError(reason.message));
  }, [id]);

  useEffect(() => {
    if (order && settings) window.setTimeout(() => window.print(), 300);
  }, [order, settings]);

  if (error) return <p className="print-page">{error}</p>;
  if (!order) return <p className="print-page">Carregando…</p>;

  return (
    <div className="print-page">
      <h1>{settings?.name}</h1>
      <div style={{ textAlign: "center" }}>Pedido #{order.code}</div>
      <div style={{ textAlign: "center" }}>{new Date(order.createdAt).toLocaleString("pt-BR")}</div>
      <hr />
      <div>{order.customerName}</div>
      {order.customerPhone && <div>{formatBrazilPhone(order.customerPhone)}</div>}
      <div>{order.fulfillment === "delivery" ? `${order.address} · ${order.zoneName}` : "RETIRADA NA LOJA"}</div>
      <hr />
      {order.items.map((item, index) => (
        <div key={index} style={{ marginBottom: 4 }}>
          <div className="row"><span>{item.quantity}x {item.name}</span><span>{formatMoney(item.lineTotalCents)}</span></div>
          {item.optionsText && <div>  {item.optionsText}</div>}
          {item.note && <div>  OBS: {item.note}</div>}
        </div>
      ))}
      <hr />
      <div className="row"><span>Subtotal</span><span>{formatMoney(order.subtotalCents)}</span></div>
      {order.fulfillment === "delivery" && <div className="row"><span>Frete</span><span>{formatMoney(order.deliveryCents)}</span></div>}
      <div className="row" style={{ fontWeight: 700 }}><span>TOTAL</span><span>{formatMoney(order.totalCents)}</span></div>
      <div>{paymentLabel(order.payment)}{order.paidAt ? " (pago)" : ""}</div>
      {order.changeForCents && <div>Troco para {formatMoney(order.changeForCents)}</div>}
      <hr />
      <button className="btn btn-sm no-print" onClick={() => window.print()}>Imprimir de novo</button>
    </div>
  );
}
