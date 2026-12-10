import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatMoney, parseMoney } from "../../shared/money";
import { cartLineCents } from "../../shared/pricing";
import type { Fulfillment, Payment } from "../../shared/types";
import { api } from "../api";
import { BackIcon, PixIcon } from "../ui/icons";
import { optionsText, useStore } from "./StoreContext";

const customerStorageKey = "cardapio:cliente:v1";

interface SavedCustomer {
  name: string;
  phone: string;
  address: string;
  zoneId: number | null;
}

function readCustomer(): SavedCustomer {
  try {
    return { name: "", phone: "", address: "", zoneId: null, ...JSON.parse(localStorage.getItem(customerStorageKey) ?? "{}") };
  } catch {
    return { name: "", phone: "", address: "", zoneId: null };
  }
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { store, cart, setQuantity, clearCart, cartTotalCents, reload } = useStore();
  const saved = readCustomer();
  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [address, setAddress] = useState(saved.address);
  const [zoneId, setZoneId] = useState<number | null>(saved.zoneId);
  const [fulfillment, setFulfillment] = useState<Fulfillment>("delivery");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [changeFor, setChangeFor] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!store) return;
    if (!store.settings.deliveryEnabled && store.settings.pickupEnabled) setFulfillment("pickup");
    if (payment === null) {
      setPayment(store.settings.pixEnabled ? "pix" : store.settings.payOnDeliveryCash ? "cash" : store.settings.payOnDeliveryCard ? "card" : null);
    }
  }, [store, payment]);

  if (!store) return <div className="loading">Carregando…</div>;
  const { settings } = store;

  if (cart.length === 0) {
    return (
      <div className="checkout">
        <header className="page-head">
          <Link to="/" className="icon-btn" aria-label="Voltar ao cardápio"><BackIcon /></Link>
          <h1 className="display">Seu carrinho</h1>
        </header>
        <div className="loading" style={{ flexDirection: "column", gap: 12 }}>
          <span>Seu carrinho está vazio.</span>
          <Link className="btn" to="/">Ver o cardápio</Link>
        </div>
      </div>
    );
  }

  const zone = store.zones.find((candidate) => candidate.id === zoneId);
  const freeDelivery = settings.freeDeliveryAboveCents > 0 && cartTotalCents >= settings.freeDeliveryAboveCents;
  const deliveryCents = fulfillment === "delivery" && zone && !freeDelivery ? zone.feeCents : 0;
  const totalCents = cartTotalCents + deliveryCents;
  const belowMinimum = cartTotalCents < settings.minOrderCents;
  const payOnDelivery = settings.payOnDeliveryCash || settings.payOnDeliveryCard;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!payment) return setError("Escolha a forma de pagamento.");
    if (fulfillment === "delivery" && !zone) return setError("Escolha o seu bairro.");
    const changeForCents = payment === "cash" && changeFor.trim() ? parseMoney(changeFor) : null;
    if (payment === "cash" && changeFor.trim() && changeForCents === null) return setError("Valor do troco inválido.");
    setSending(true);
    try {
      const { code } = await api.post<{ code: string }>("/api/pedidos", {
        customerName: name.trim(),
        customerPhone: phone,
        fulfillment,
        address: fulfillment === "delivery" ? address.trim() : "",
        zoneId: fulfillment === "delivery" ? zoneId : null,
        payment,
        changeForCents,
        items: cart.map((line) => ({ productId: line.productId, quantity: line.quantity, options: line.options, note: line.note })),
        website: honeypot,
      });
      localStorage.setItem(customerStorageKey, JSON.stringify({ name: name.trim(), phone, address: address.trim(), zoneId }));
      clearCart();
      navigate(`/pedido/${code}`, { replace: true });
    } catch (reason) {
      setError((reason as Error).message);
      reload();
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="checkout" onSubmit={submit}>
      <header className="page-head">
        <Link to="/" className="icon-btn" aria-label="Voltar ao cardápio"><BackIcon /></Link>
        <h1 className="display">Fechar pedido</h1>
      </header>
      <div className="checkout-body">
        <div className="card" style={{ padding: "4px 14px" }}>
          {cart.map((line) => {
            const product = store.menu.products.find((candidate) => candidate.id === line.productId);
            if (!product) return null;
            const details = [optionsText(store, line.options), line.note].filter(Boolean).join(" · ");
            return (
              <div key={line.key} className="line-item">
                <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{product.name}</span>
                  {details && <span className="muted" style={{ fontSize: 13 }}>{details}</span>}
                  <span className="stepper">
                    <button type="button" aria-label={`Diminuir ${product.name}`} onClick={() => setQuantity(line.key, line.quantity - 1)}>−</button>
                    <span>{line.quantity}</span>
                    <button type="button" aria-label={`Aumentar ${product.name}`} onClick={() => setQuantity(line.key, line.quantity + 1)}>+</button>
                  </span>
                </span>
                <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{formatMoney(cartLineCents(store.menu, line.productId, line.options, line.quantity))}</span>
              </div>
            );
          })}
        </div>
        <Link to="/" style={{ fontSize: 14, fontWeight: 600, textAlign: "center" }}>Adicionar mais itens</Link>

        {settings.deliveryEnabled && settings.pickupEnabled && (
          <div className="segmented" role="radiogroup" aria-label="Como receber">
            <button type="button" role="radio" aria-checked={fulfillment === "delivery"} onClick={() => setFulfillment("delivery")}>Entrega</button>
            <button type="button" role="radio" aria-checked={fulfillment === "pickup"} onClick={() => setFulfillment("pickup")}>Retirar na loja</button>
          </div>
        )}

        <div className="two-cols">
          <label className="field">
            Seu nome
            <input className="input" required minLength={2} maxLength={60} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">
            WhatsApp
            <input className="input" required inputMode="tel" autoComplete="tel" placeholder="(11) 9 1234-5678" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
        </div>

        {fulfillment === "delivery" && (
          <>
            <label className="field">
              Endereço
              <input className="input" required minLength={5} maxLength={160} autoComplete="street-address" placeholder="Rua, número, complemento" value={address} onChange={(event) => setAddress(event.target.value)} />
            </label>
            <label className="field">
              Bairro
              <select className="select" required value={zoneId ?? ""} onChange={(event) => setZoneId(event.target.value ? Number(event.target.value) : null)}>
                <option value="">Escolha o bairro</option>
                {store.zones.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} · {candidate.feeCents === 0 ? "frete grátis" : formatMoney(candidate.feeCents)}
                  </option>
                ))}
              </select>
              <span className="hint">Seu bairro não está na lista? A loja ainda não entrega aí.</span>
            </label>
          </>
        )}

        <div className="field">
          Pagamento
          <div className="two-cols" role="radiogroup" aria-label="Forma de pagamento">
            {settings.pixEnabled && (
              <button type="button" role="radio" aria-checked={payment === "pix"} className="pay-option" onClick={() => setPayment("pix")}>
                <PixIcon size={18} /> Pix
              </button>
            )}
            {settings.payOnDeliveryCash && (
              <button type="button" role="radio" aria-checked={payment === "cash"} className="pay-option" onClick={() => setPayment("cash")}>
                Dinheiro {fulfillment === "delivery" ? "na entrega" : "na retirada"}
              </button>
            )}
            {settings.payOnDeliveryCard && (
              <button type="button" role="radio" aria-checked={payment === "card"} className="pay-option" onClick={() => setPayment("card")}>
                Cartão {fulfillment === "delivery" ? "na entrega" : "na retirada"}
              </button>
            )}
          </div>
          {!settings.pixEnabled && !payOnDelivery && <span className="error-box">A loja ainda não configurou formas de pagamento.</span>}
        </div>

        {payment === "cash" && (
          <label className="field">
            Troco para quanto? (opcional)
            <input className="input" inputMode="decimal" placeholder="Ex.: 50" value={changeFor} onChange={(event) => setChangeFor(event.target.value)} />
          </label>
        )}

        <div className="honeypot" aria-hidden="true">
          <label>
            Não preencha
            <input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
          </label>
        </div>

        <div className="totals">
          <div><span>Subtotal</span><span>{formatMoney(cartTotalCents)}</span></div>
          {fulfillment === "delivery" && (
            <div>
              <span>Frete{zone ? ` · ${zone.name}` : ""}</span>
              <span>{zone ? (deliveryCents === 0 ? "Grátis" : formatMoney(deliveryCents)) : "escolha o bairro"}</span>
            </div>
          )}
          <div className="grand"><span>Total</span><span>{formatMoney(totalCents)}</span></div>
        </div>

        {belowMinimum && <div className="error-box">O pedido mínimo é {formatMoney(settings.minOrderCents)}.</div>}
        {!store.status.open && <div className="error-box">A loja está fechada agora. {store.status.label}.</div>}
        {error && <div className="error-box" role="alert">{error}</div>}
      </div>

      <div className="bottom-bar">
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={sending || belowMinimum || !store.status.open || !payment}>
          {sending ? "Enviando…" : `Confirmar pedido · ${formatMoney(totalCents)}`}
        </button>
      </div>
    </form>
  );
}
