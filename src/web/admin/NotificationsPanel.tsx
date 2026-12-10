import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { BellIcon, CloseIcon } from "../ui/icons";
import { useSaveState } from "./fields";

interface Device {
  endpoint: string;
  label: string;
  createdAt: number;
  lastOkAt: number | null;
}

type Platform = "android" | "iphone";

const steps: Record<Platform, string[]> = {
  android: [
    "Abra o painel no Chrome.",
    "Toque nos 3 pontinhos e em “Adicionar à tela inicial” (ou “Instalar app”).",
    "Abra pelo ícone novo, entre com seu e-mail e senha e toque em “Ligar avisos”. Depois, “Permitir”.",
  ],
  iphone: [
    "Abra o painel no Safari (iOS 16.4 ou mais novo).",
    "Toque em Compartilhar e em “Adicionar à Tela de Início”.",
    "Abra pelo ícone novo, entre com seu e-mail e senha e toque em “Ligar avisos”. Depois, “Permitir”.",
  ],
};

function keyBytes(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function deviceLabel(): string {
  const agent = navigator.userAgent;
  const system = /Android/.test(agent) ? "Android" : /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "Mac" : "Aparelho";
  const browser = /Edg\//.test(agent) ? "Edge" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : "";
  return browser ? `${system} · ${browser}` : system;
}

const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIos = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent);
const standalone =
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export function NotificationsPanel() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [publicKey, setPublicKey] = useState("");
  const [myEndpoint, setMyEndpoint] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform>(isIos ? "iphone" : "android");
  const { busy, run, feedback } = useSaveState();

  const load = useCallback(async () => {
    const data = await api.get<{ publicKey: string; devices: Device[] }>("/api/admin/avisos");
    setDevices(data.devices);
    setPublicKey(data.publicKey);
    if (supported) {
      const registration = await navigator.serviceWorker.getRegistration("/painel");
      const subscription = await registration?.pushManager.getSubscription();
      setMyEndpoint(subscription && data.devices.some((device) => device.endpoint === subscription.endpoint) ? subscription.endpoint : null);
    }
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const on = Boolean(myEndpoint);
  const blockedOnIphone = isIos && !standalone;

  const turnOn = () =>
    run(async () => {
      if (!supported) throw new Error("Este navegador não aceita avisos. Use o Chrome no Android ou o Safari no iPhone.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("O celular não deu permissão. Libere as notificações deste site nos ajustes e tente de novo.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/painel" });
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api.post("/api/admin/avisos", { endpoint: json.endpoint, keys: json.keys, label: deviceLabel() });
      await load();
    }, "Avisos ligados neste aparelho.");

  const turnOff = () =>
    run(async () => {
      const registration = await navigator.serviceWorker.getRegistration("/painel");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api.post("/api/admin/avisos/remover", { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      await load();
    }, "Avisos desligados neste aparelho.");

  const test = () => run(() => api.post("/api/admin/avisos/teste", { endpoint: myEndpoint }), "Aviso enviado. Deve chegar em alguns segundos.");

  const remove = (device: Device) =>
    run(async () => {
      await api.post("/api/admin/avisos/remover", { endpoint: device.endpoint });
      await load();
    }, `${device.label || "Aparelho"} removido.`);

  return (
    <>
      <section className="option-group is-required" aria-labelledby="titulo-avisos" style={{ margin: 0 }}>
        <div className="option-head">
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span className="group-kicker">Pedido novo no celular</span>
            <h2 className="group-title" id="titulo-avisos">Avisos de pedido</h2>
          </div>
          {on ? <span className="required done">Ligado</span> : <span className="optional-tag">Desligado</span>}
        </div>
        <div className="note-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: "var(--ink-2)" }}>Chega mesmo com o celular bloqueado e o painel fechado:</p>
          <div className="push-sample" aria-label="Exemplo de aviso">
            <span className="push-sample-icon"><BellIcon size={20} /></span>
            <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span className="muted" style={{ fontSize: 12 }}>agora</span>
              <strong style={{ fontSize: 14 }}>Pedido novo #K7M2Q</strong>
            </span>
          </div>
          {feedback}
          {blockedOnIphone && !on ? (
            <p className="hint" style={{ margin: 0 }}>No iPhone, os avisos só funcionam pelo ícone da tela de início. Siga os passos abaixo.</p>
          ) : on ? (
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={test}>Mandar aviso de teste</button>
              <button className="btn" disabled={busy} onClick={turnOff}>Desligar</button>
            </div>
          ) : (
            <button className="btn btn-primary btn-lg" disabled={busy || !publicKey} onClick={turnOn}>Ligar avisos neste aparelho</button>
          )}
        </div>
      </section>

      <section className="option-group" aria-labelledby="titulo-passos" style={{ margin: 0 }}>
        <div className="option-head" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
          <h2 className="group-title" id="titulo-passos">Antes de ligar</h2>
          <div className="segmented" role="tablist" aria-label="Tipo de celular" style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            <button role="tab" aria-selected={platform === "android"} aria-checked={platform === "android"} onClick={() => setPlatform("android")}>Android</button>
            <button role="tab" aria-selected={platform === "iphone"} aria-checked={platform === "iphone"} onClick={() => setPlatform("iphone")}>iPhone</button>
          </div>
        </div>
        <ol className="push-steps">
          {steps[platform].map((text, index) => (
            <li key={index}><span className="step-number">{index + 1}</span><span>{text}</span></li>
          ))}
        </ol>
      </section>

      {devices.length > 0 && (
        <section className="panel" aria-labelledby="titulo-aparelhos" style={{ padding: 0, gap: 0 }}>
          <h2 id="titulo-aparelhos" style={{ padding: "12px 14px 4px", fontSize: 13, color: "var(--muted)" }}>Aparelhos que recebem aviso</h2>
          {devices.map((device) => (
            <div key={device.endpoint} className="device-row">
              <span>{device.label || "Aparelho"}{device.endpoint === myEndpoint ? " (este)" : ""}</span>
              <button className="icon-btn" aria-label={`Remover ${device.label || "aparelho"}`} disabled={busy} onClick={() => remove(device)}><CloseIcon size={16} /></button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
