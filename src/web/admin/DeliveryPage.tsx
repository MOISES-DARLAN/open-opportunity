import { useEffect, useState } from "react";
import type { DeliveryZone } from "../../shared/types";
import { api } from "../api";
import { CloseIcon } from "../ui/icons";
import { useAdmin } from "./AdminContext";
import { MoneyInput, useSaveState } from "./fields";

interface ZoneDraft {
  key: string;
  name: string;
  feeCents: number;
  active: boolean;
}

export function DeliveryPage() {
  const { settings, saveSettings } = useAdmin();
  const [zones, setZones] = useState<ZoneDraft[] | null>(null);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);
  const [cash, setCash] = useState(true);
  const [card, setCard] = useState(true);
  const [minOrderCents, setMinOrderCents] = useState(0);
  const [freeAbove, setFreeAbove] = useState(0);
  const [etaText, setEtaText] = useState("");
  const { busy, run, feedback } = useSaveState();

  useEffect(() => {
    api.get<DeliveryZone[]>("/api/admin/zonas").then((list) =>
      setZones(list.map((zone) => ({ key: String(zone.id), name: zone.name, feeCents: zone.feeCents, active: zone.active }))),
    );
  }, []);

  useEffect(() => {
    if (!settings) return;
    setDeliveryEnabled(settings.deliveryEnabled);
    setPickupEnabled(settings.pickupEnabled);
    setCash(settings.payOnDeliveryCash);
    setCard(settings.payOnDeliveryCard);
    setMinOrderCents(settings.minOrderCents);
    setFreeAbove(settings.freeDeliveryAboveCents);
    setEtaText(settings.etaText);
  }, [settings]);

  if (!zones || !settings) return <div className="loading">Carregando…</div>;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    run(async () => {
      if (!deliveryEnabled && !pickupEnabled) throw new Error("Deixe ao menos entrega ou retirada ligada.");
      await saveSettings({ deliveryEnabled, pickupEnabled, payOnDeliveryCash: cash, payOnDeliveryCard: card, minOrderCents, freeDeliveryAboveCents: freeAbove, etaText });
      const saved = await api.put<DeliveryZone[]>(
        "/api/admin/zonas",
        zones.filter((zone) => zone.name.trim()).map((zone) => ({ name: zone.name.trim(), feeCents: zone.feeCents, active: zone.active })),
      );
      setZones(saved.map((zone) => ({ key: String(zone.id), name: zone.name, feeCents: zone.feeCents, active: zone.active })));
    });
  };

  const update = (key: string, changes: Partial<ZoneDraft>) => setZones(zones.map((zone) => (zone.key === key ? { ...zone, ...changes } : zone)));

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="admin-title">
        <h1 className="display">Entrega e frete</h1>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
      </div>
      {feedback}
      <div className="split">
        <section className="panel grow" aria-label="Bairros e frete">
          <h2>Bairros atendidos</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>A cliente escolhe o bairro e o frete entra no total. Bairro desligado some da lista.</p>
          <table className="table zones-table">
            <thead><tr><th>Bairro</th><th style={{ width: 130 }}>Frete</th><th style={{ width: 70 }}>Ativo</th><th style={{ width: 44 }}><span className="sr-only">Remover</span></th></tr></thead>
            <tbody>
              {zones.map((zone, index) => (
                <tr key={zone.key}>
                  <td><input className="input" aria-label={`Bairro ${index + 1}`} maxLength={60} value={zone.name} onChange={(event) => update(zone.key, { name: event.target.value })} /></td>
                  <td><MoneyInput label={`Frete do bairro ${index + 1}`} cents={zone.feeCents} onChange={(feeCents) => update(zone.key, { feeCents })} /></td>
                  <td><label className="switch"><input type="checkbox" aria-label={`Bairro ${index + 1} ativo`} checked={zone.active} onChange={(event) => update(zone.key, { active: event.target.checked })} /></label></td>
                  <td><button type="button" className="icon-btn" style={{ width: 36, height: 36, background: "transparent" }} aria-label={`Remover bairro ${index + 1}`} onClick={() => setZones(zones.filter((item) => item.key !== zone.key))}><CloseIcon size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setZones([...zones, { key: crypto.randomUUID(), name: "", feeCents: 0, active: true }])}>Adicionar bairro</button>
        </section>
        <section className="panel side" aria-label="Regras de entrega">
          <h2>Regras</h2>
          <label className="switch"><input type="checkbox" checked={deliveryEnabled} onChange={(event) => setDeliveryEnabled(event.target.checked)} />Faço entregas</label>
          <label className="switch"><input type="checkbox" checked={pickupEnabled} onChange={(event) => setPickupEnabled(event.target.checked)} />Cliente pode retirar na loja</label>
          <label className="switch"><input type="checkbox" checked={cash} onChange={(event) => setCash(event.target.checked)} />Aceito dinheiro na entrega</label>
          <label className="switch"><input type="checkbox" checked={card} onChange={(event) => setCard(event.target.checked)} />Aceito cartão na entrega</label>
          <label className="field">Pedido mínimo<MoneyInput label="Pedido mínimo" cents={minOrderCents} onChange={setMinOrderCents} /><span className="hint">Deixe em branco para não ter mínimo.</span></label>
          <label className="field">Frete grátis a partir de<MoneyInput label="Frete grátis a partir de" cents={freeAbove} onChange={setFreeAbove} /><span className="hint">Em branco = nunca grátis.</span></label>
          <label className="field">Tempo de entrega<input className="input" maxLength={40} placeholder="Ex.: 30–45 min" value={etaText} onChange={(event) => setEtaText(event.target.value)} /></label>
        </section>
      </div>
    </form>
  );
}
