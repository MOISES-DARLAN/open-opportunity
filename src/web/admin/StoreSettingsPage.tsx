import { useEffect, useState } from "react";
import type { PixKeyType, SoldOutMode, StoreSettings } from "../../shared/types";
import { formatBrazilPhone } from "../../shared/phone";
import { imageUrl, uploadImage } from "../api";
import { useAdmin } from "./AdminContext";
import { ColorPicker, pixKeyLabels, useSaveState } from "./fields";

type Form = Pick<
  StoreSettings,
  "name" | "tagline" | "logoKey" | "coverKey" | "accent" | "whatsapp" | "address" | "pixKeyType" | "pixKey" | "pixName" | "pixCity" | "soldOutMode" | "privacyText"
>;

export function StoreSettingsPage() {
  const { settings, saveSettings } = useAdmin();
  const [form, setForm] = useState<Form | null>(null);
  const { busy, run, feedback, setMessage } = useSaveState();

  useEffect(() => {
    if (!settings || form) return;
    setForm({
      name: settings.name,
      tagline: settings.tagline,
      logoKey: settings.logoKey,
      coverKey: settings.coverKey,
      accent: settings.accent,
      whatsapp: settings.whatsapp ? formatBrazilPhone(settings.whatsapp) : "",
      address: settings.address,
      pixKeyType: settings.pixKeyType,
      pixKey: settings.pixKey,
      pixName: settings.pixName,
      pixCity: settings.pixCity,
      soldOutMode: settings.soldOutMode,
      privacyText: settings.privacyText,
    });
  }, [settings, form]);

  if (!form || !settings) return <div className="loading">Carregando…</div>;
  const update = (changes: Partial<Form>) => setForm({ ...form, ...changes });

  const upload = (field: "logoKey" | "coverKey", maxSide: number) => async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      update({ [field]: await uploadImage(file, maxSide) });
    } catch (reason) {
      setMessage({ kind: "error", text: (reason as Error).message });
    }
  };

  const logo = imageUrl(form.logoKey);
  const cover = imageUrl(form.coverKey);

  return (
    <form onSubmit={(event) => { event.preventDefault(); run(() => saveSettings(form)); }} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="admin-title">
        <h1 className="display">Loja e aparência</h1>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
      </div>
      {feedback}
      <div className="split">
        <div className="grow">
          <section className="panel" aria-label="Identidade">
            <h2>Identidade</h2>
            <label className="field">Nome da loja<input className="input" required maxLength={60} value={form.name} onChange={(event) => update({ name: event.target.value })} /></label>
            <label className="field">Frase curta (opcional)<input className="input" maxLength={120} placeholder="Ex.: Doces caseiros feitos no dia" value={form.tagline} onChange={(event) => update({ tagline: event.target.value })} /></label>
            <ColorPicker value={form.accent} onChange={(accent) => update({ accent })} />
            <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <div className="field">
                Logo
                <span className="shop-logo" style={{ width: 72, height: 72 }}>{logo ? <img src={logo} alt="" /> : form.name.slice(0, 1)}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  <label className="btn btn-sm">Trocar<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload("logoKey", 512)} /></label>
                  {logo && <button type="button" className="btn btn-sm btn-ghost" onClick={() => update({ logoKey: null })}>Tirar</button>}
                </span>
              </div>
              <div className="field" style={{ flex: 1, minWidth: 220 }}>
                Capa
                <span className="photo" style={{ height: 72, borderRadius: 4, background: form.accent }}>{cover && <img src={cover} alt="" />}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  <label className="btn btn-sm">Trocar<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload("coverKey", 1600)} /></label>
                  {cover && <button type="button" className="btn btn-sm btn-ghost" onClick={() => update({ coverKey: null })}>Tirar</button>}
                </span>
              </div>
            </div>
            <label className="field">
              Produto esgotado
              <select className="select" value={form.soldOutMode} onChange={(event) => update({ soldOutMode: event.target.value as SoldOutMode })}>
                <option value="dim">Aparece apagado</option>
                <option value="hide">Some do cardápio</option>
              </select>
            </label>
          </section>
          <section className="panel" aria-label="Privacidade">
            <h2>Texto de privacidade</h2>
            <label className="field">
              Aparece na página "Privacidade" do site
              <textarea className="textarea" style={{ minHeight: 140 }} maxLength={6000} placeholder="Deixe em branco para usar o texto padrão." value={form.privacyText} onChange={(event) => update({ privacyText: event.target.value })} />
            </label>
          </section>
        </div>
        <div className="side" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="panel" aria-label="Contato">
            <h2>Contato</h2>
            <label className="field">WhatsApp da loja<input className="input" inputMode="tel" value={form.whatsapp} onChange={(event) => update({ whatsapp: event.target.value })} /></label>
            <label className="field">Endereço<input className="input" maxLength={160} value={form.address} onChange={(event) => update({ address: event.target.value })} /></label>
          </section>
          <section className="panel" aria-label="Pix">
            <h2>Pix</h2>
            <span className={settings.pixReady ? "ok-box" : "error-box"}>{settings.pixReady ? "Pix pronto: as clientes recebem o QR Code com o valor certo." : "Pix incompleto: as clientes não vão ver a opção Pix."}</span>
            <label className="field">
              Tipo da chave
              <select className="select" value={form.pixKeyType} onChange={(event) => update({ pixKeyType: event.target.value as PixKeyType })}>
                {Object.entries(pixKeyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="field">Chave Pix<input className="input" maxLength={77} value={form.pixKey} onChange={(event) => update({ pixKey: event.target.value })} /></label>
            <label className="field">Nome do recebedor<input className="input" maxLength={60} value={form.pixName} onChange={(event) => update({ pixName: event.target.value })} />{form.pixName.trim().length > 25 && <span className="hint">O Pix só aceita 25 letras: no QR Code vai aparecer "{form.pixName.trim().slice(0, 25)}". O banco da cliente mostra o nome completo cadastrado na sua conta.</span>}</label>
            <label className="field">Cidade<input className="input" maxLength={40} value={form.pixCity} onChange={(event) => update({ pixCity: event.target.value })} /></label>
          </section>
        </div>
      </div>
    </form>
  );
}
