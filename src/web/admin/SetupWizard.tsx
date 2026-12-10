import { applyAccent } from "../theme";
import { formatBrazilPhone } from "../../shared/phone";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { formatMoney, parseMoney } from "../../shared/money";
import type { DeliveryZone, OpeningRange, PixKeyType } from "../../shared/types";
import { api, imageUrl, uploadImage } from "../api";
import { CheckIcon } from "../ui/icons";
import { useAdmin } from "./AdminContext";
import { ColorPicker, pixKeyLabels } from "./fields";

const steps = ["Código de instalação", "Seu acesso", "Sua loja", "Pix e WhatsApp", "Entrega e horários", "Primeiros produtos"];

function StepList({ current }: { current: number }) {
  return (
    <ol className="wizard-steps" aria-label="Etapas">
      <li className="display" style={{ fontSize: 20, color: "#fff", paddingBottom: 18 }}>Vamos abrir sua loja</li>
      {steps.map((label, index) => (
        <li key={label} className={index < current ? "done" : index === current ? "current" : undefined} aria-current={index === current ? "step" : undefined}>
          <span className="num">{index < current ? <CheckIcon size={14} /> : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

export function SetupWizard({ onAccountCreated, startAtStore = false }: { onAccountCreated: () => void; startAtStore?: boolean }) {
  return (
    <div className="auth-page">
      {startAtStore ? <StoreSteps /> : <AccountSteps onAccountCreated={onAccountCreated} />}
    </div>
  );
}

function AccountSteps({ onAccountCreated }: { onAccountCreated: () => void }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (step === 1 && password !== confirm) return setError("As senhas não são iguais.");
    setBusy(true);
    try {
      if (step === 0) {
        await api.post("/api/conta/setup", { code, checkOnly: true });
        setStep(1);
      } else {
        await api.post("/api/conta/setup", { code, email, password });
        navigate("/painel/configurar", { replace: true });
        onAccountCreated();
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wizard">
      <StepList current={step} />
      <div className="wizard-body">
        <form className="wizard-form" onSubmit={submit}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="muted" style={{ fontSize: 13 }}>Etapa {step + 1} de 6</span>
            <h1 className="display" style={{ fontSize: 28 }}>{step === 0 ? "Confirme que a loja é sua" : "Crie o seu acesso"}</h1>
          </div>
          {step === 0 ? (
            <label className="field">
              Código de instalação
              <input className="input" type="password" required autoFocus value={code} onChange={(event) => setCode(event.target.value)} />
              <span className="hint">É o código secreto que você escolheu ao instalar na Cloudflare (SETUP_CODE).</span>
            </label>
          ) : (
            <>
              <label className="field">
                Seu e-mail
                <input className="input" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <label className="field">
                Senha
                <input className="input" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(event) => setPassword(event.target.value)} />
                <span className="hint">Pelo menos 10 caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.</span>
              </label>
              <label className="field">
                Repita a senha
                <input className="input" type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
              </label>
            </>
          )}
          {error && <div className="error-box" role="alert">{error}</div>}
          <div className="wizard-actions">
            {step === 1 ? <button type="button" className="btn" onClick={() => setStep(0)}>Voltar</button> : <span />}
            <button className="btn btn-dark btn-lg" disabled={busy}>{busy ? "Aguarde…" : step === 0 ? "Continuar" : "Criar acesso"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function StoreSteps() {
  const navigate = useNavigate();
  const { settings, saveSettings } = useAdmin();
  const [step, setStep] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [accent, setAccent] = useState("#D9472B");
  const [logoKey, setLogoKey] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>("phone");
  const [pixKey, setPixKey] = useState("");
  const [pixName, setPixName] = useState("");
  const [pixCity, setPixCity] = useState("");
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);
  const [zones, setZones] = useState<{ name: string; fee: string }[]>([{ name: "", fee: "" }]);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [opens, setOpens] = useState("10:00");
  const [closes, setCloses] = useState("22:00");

  const [loaded, setLoaded] = useState(false);
  useEffect(() => applyAccent(accent), [accent]);
  useEffect(() => {
    if (!settings || loaded) return;
    setLoaded(true);
    setName(settings.name === "Minha loja" ? "" : settings.name);
    setAddress(settings.address);
    setAccent(settings.accent);
    setLogoKey(settings.logoKey);
    setWhatsapp(settings.whatsapp ? formatBrazilPhone(settings.whatsapp) : "");
    setPixKeyType(settings.pixKeyType);
    setPixKey(settings.pixKey);
    setPixName(settings.pixName);
    setPixCity(settings.pixCity);
    setDeliveryEnabled(settings.deliveryEnabled);
    setPickupEnabled(settings.pickupEnabled);
  }, [settings, loaded]);

  const next = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step === 2) {
        await saveSettings({ name: name.trim(), address: address.trim(), accent, logoKey, pixName: pixName || name.trim() });
        if (!pixName) setPixName(name.trim());
      } else if (step === 3) {
        await saveSettings({ whatsapp, pixKeyType, pixKey, pixName, pixCity });
      } else if (step === 4) {
        await saveSettings({ deliveryEnabled, pickupEnabled });
        const validZones = zones.filter((zone) => zone.name.trim());
        const parsed = validZones.map((zone) => ({ name: zone.name.trim(), feeCents: zone.fee.trim() ? parseMoney(zone.fee) ?? -1 : 0, active: true }));
        if (parsed.some((zone) => zone.feeCents < 0)) throw new Error("Algum frete está com valor estranho. Use só números, como 5 ou 7,50.");
        if (deliveryEnabled) await api.put<DeliveryZone[]>("/api/admin/zonas", parsed);
        const ranges: OpeningRange[] = days.map((weekday) => ({ weekday, opens, closes }));
        await api.put("/api/admin/horarios", ranges);
      }
      setStep((value) => value + 1);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const logo = imageUrl(logoKey);

  return (
    <div className="wizard">
      <StepList current={step} />
      <div className="wizard-body">
        <form className="wizard-form" onSubmit={next}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="muted" style={{ fontSize: 13 }}>Etapa {step + 1} de 6</span>
            <h1 className="display" style={{ fontSize: 28 }}>
              {["", "", "Como sua loja aparece", "Como você recebe", "Entrega e horários", "Agora, o cardápio"][step]}
            </h1>
          </div>

          {step === 2 && (
            <>
              <label className="field">
                Nome da loja
                <input className="input" required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <div className="field">
                Logo
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span className="shop-logo" style={{ width: 56, height: 56 }}>{logo ? <img src={logo} alt="" /> : (name || "L").slice(0, 1)}</span>
                  <label className="btn btn-sm">
                    Enviar imagem
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        try {
                          setLogoKey(await uploadImage(file, 512));
                        } catch (reason) {
                          setError((reason as Error).message);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <ColorPicker value={accent} onChange={setAccent} />
              <label className="field">
                Endereço da loja
                <input className="input" maxLength={160} value={address} onChange={(event) => setAddress(event.target.value)} />
                <span className="hint">Aparece para quem escolhe retirar na loja.</span>
              </label>
            </>
          )}

          {step === 3 && (
            <>
              <label className="field">
                WhatsApp da loja
                <input className="input" required inputMode="tel" placeholder="(11) 9 1234-5678" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} />
                <span className="hint">É para este número que as clientes vão mandar o pedido.</span>
              </label>
              <label className="field">
                Tipo da chave Pix
                <select className="select" value={pixKeyType} onChange={(event) => setPixKeyType(event.target.value as PixKeyType)}>
                  {Object.entries(pixKeyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="field">
                Chave Pix
                <input className="input" required value={pixKey} onChange={(event) => setPixKey(event.target.value)} />
              </label>
              <div className="two-cols">
                <label className="field">
                  Nome do recebedor
                  <input className="input" required maxLength={60} value={pixName} onChange={(event) => setPixName(event.target.value)} />{pixName.trim().length > 25 && <span className="hint">O Pix só aceita 25 letras: no QR Code vai aparecer "{pixName.trim().slice(0, 25)}". O banco da cliente mostra o nome completo cadastrado na sua conta.</span>}
                </label>
                <label className="field">
                  Cidade
                  <input className="input" required maxLength={40} value={pixCity} onChange={(event) => setPixCity(event.target.value)} />
                </label>
              </div>
              <span className="hint">O nome e a cidade são exigidos pelo padrão do Pix. Use os mesmos do banco.</span>
            </>
          )}

          {step === 4 && (
            <>
              <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                <label className="switch"><input type="checkbox" checked={deliveryEnabled} onChange={(event) => setDeliveryEnabled(event.target.checked)} />Faço entregas</label>
                <label className="switch"><input type="checkbox" checked={pickupEnabled} onChange={(event) => setPickupEnabled(event.target.checked)} />Cliente pode retirar</label>
              </div>
              {deliveryEnabled && (
                <div className="field">
                  Bairros que você atende e o frete de cada um
                  {zones.map((zone, index) => (
                    <div key={index} style={{ display: "flex", gap: 8 }}>
                      <input className="input" placeholder="Bairro" aria-label={`Bairro ${index + 1}`} value={zone.name} onChange={(event) => setZones(zones.map((item, position) => (position === index ? { ...item, name: event.target.value } : item)))} />
                      <input className="input" style={{ width: 110 }} inputMode="decimal" placeholder="Grátis" aria-label={`Frete do bairro ${index + 1}`} value={zone.fee} onChange={(event) => setZones(zones.map((item, position) => (position === index ? { ...item, fee: event.target.value } : item)))} />
                    </div>
                  ))}
                  <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setZones([...zones, { name: "", fee: "" }])}>Mais um bairro</button>
                </div>
              )}
              <div className="field">
                Dias de funcionamento
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {weekdays.map((label, weekday) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={days.includes(weekday)}
                      className={`btn btn-sm${days.includes(weekday) ? " btn-dark" : ""}`}
                      onClick={() => setDays(days.includes(weekday) ? days.filter((day) => day !== weekday) : [...days, weekday].sort())}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="two-cols">
                <label className="field">Abre às<input className="input" type="time" required value={opens} onChange={(event) => setOpens(event.target.value)} /></label>
                <label className="field">Fecha às<input className="input" type="time" required value={closes} onChange={(event) => setCloses(event.target.value)} /></label>
              </div>
              <span className="hint">Dá para ter horários diferentes por dia depois, em Horários.</span>
            </>
          )}

          {step === 5 && (
            <>
              <p style={{ margin: 0, lineHeight: 1.5 }}>
                Sua loja está pronta. Falta cadastrar as categorias e os produtos. Depois é só divulgar o link do site.
              </p>
              <div className="ok-box">Pix: {settings?.pixReady ? "configurado" : "falta configurar"} · Frete: {settings?.deliveryEnabled ? "entrega ativa" : "só retirada"}</div>
            </>
          )}

          {error && <div className="error-box" role="alert">{error}</div>}

          <div className="wizard-actions">
            {step > 2 && step < 5 ? <button type="button" className="btn" onClick={() => setStep(step - 1)}>Voltar</button> : <span />}
            {step < 5 ? (
              <button className="btn btn-dark btn-lg" disabled={busy}>{busy ? "Salvando…" : "Continuar"}</button>
            ) : (
              <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate("/painel/cardapio")}>Montar o cardápio</button>
            )}
          </div>
        </form>

        {step === 2 && (
          <div style={{ flex: "1 1 240px", display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }} aria-hidden="true">
            <span className="muted" style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>Prévia ao vivo</span>
            <div className="preview-phone">
              <div style={{ height: 90, background: accent }} />
              <div style={{ margin: "-24px 10px 0", position: "relative", background: "#fff", borderRadius: 4, padding: 10, display: "flex", gap: 10, alignItems: "center", boxShadow: "0 6px 16px rgba(23,32,27,0.1)" }}>
                <span className="shop-logo" style={{ width: 38, height: 38, borderRadius: 4, fontSize: 16, color: "var(--accent-text)", background: `color-mix(in srgb, ${accent} 12%, white)` }}>
                  {logo ? <img src={logo} alt="" /> : (name || "L").slice(0, 1)}
                </span>
                <strong className="display" style={{ fontSize: 15 }}>{name || "Nome da loja"}</strong>
              </div>
              <div style={{ padding: "12px 10px", display: "flex", flexDirection: "column", gap: 8 }}>
                {[0, 1, 2].map((row) => <span key={row} style={{ height: 44, borderRadius: 4, background: "#fff", border: "1px solid var(--line)" }} />)}
                <span style={{ height: 34, borderRadius: 4, background: "var(--accent-fill)", marginTop: 6, color: "var(--on-accent)", fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  Ver carrinho · {formatMoney(2800)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
