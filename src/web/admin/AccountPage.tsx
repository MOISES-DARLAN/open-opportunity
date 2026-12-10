import { useEffect, useState } from "react";
import { api } from "../api";
import { QrCode } from "../ui/QrCode";
import { useAdmin } from "./AdminContext";
import { useSaveState } from "./fields";
import { NotificationsPanel } from "./NotificationsPanel";

interface SessionInfo {
  createdAt: number;
  lastSeenAt: number;
  userAgent: string;
  current: boolean;
}

function deviceName(userAgent: string): string {
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Chrome\//.test(userAgent) ? "Chrome" : /Firefox\//.test(userAgent) ? "Firefox" : /Safari\//.test(userAgent) ? "Safari" : "Navegador";
  const system = /Android/.test(userAgent) ? "Android" : /iPhone|iPad/.test(userAgent) ? "iPhone" : /Windows/.test(userAgent) ? "Windows" : /Mac OS/.test(userAgent) ? "Mac" : /Linux/.test(userAgent) ? "Linux" : "";
  return system ? `${browser} no ${system}` : browser;
}

export function AccountPage() {
  const { email, totpEnabled, refreshMe } = useAdmin();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const password = useSaveState();
  const twoFactor = useSaveState();
  const sessionState = useSaveState();
  const privacy = useSaveState();

  const loadSessions = () => api.get<SessionInfo[]>("/api/conta/sessoes").then(setSessions);
  useEffect(() => {
    loadSessions();
  }, []);

  return (
    <>
      <div className="admin-title"><h1 className="display">Conta e avisos</h1></div>
      <NotificationsPanel />
      <div className="split">
        <div className="grow">
          <form className="panel" aria-label="Trocar senha" onSubmit={async (event) => {
            event.preventDefault();
            if (await password.run(() => api.post("/api/conta/senha", { current, next }), "Senha trocada. As outras sessões foram encerradas.")) {
              setCurrent("");
              setNext("");
              loadSessions();
            }
          }}>
            <h2>Senha</h2>
            <span className="muted" style={{ fontSize: 14 }}>Conta: {email}</span>
            <label className="field">Senha atual<input className="input" type="password" autoComplete="current-password" required value={current} onChange={(event) => setCurrent(event.target.value)} /></label>
            <label className="field">Nova senha<input className="input" type="password" autoComplete="new-password" minLength={10} required value={next} onChange={(event) => setNext(event.target.value)} /><span className="hint">Pelo menos 10 caracteres.</span></label>
            {password.feedback}
            <button className="btn btn-dark" style={{ alignSelf: "flex-start" }} disabled={password.busy}>Trocar senha</button>
          </form>

          <section className="panel" aria-label="Verificação em duas etapas">
            <h2>Verificação em duas etapas</h2>
            <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
              Além da senha, o painel pede um código de 6 números do aplicativo autenticador do seu celular (Google Authenticator, Microsoft Authenticator, Aegis…). Mesmo que alguém descubra sua senha, não entra.
            </p>
            {totpEnabled ? (
              <form style={{ display: "flex", flexDirection: "column", gap: 10 }} onSubmit={async (event) => {
                event.preventDefault();
                if (await twoFactor.run(() => api.post("/api/conta/2fa/desativar", { password: disablePassword }), "Verificação em duas etapas desligada.")) {
                  setDisablePassword("");
                  refreshMe();
                }
              }}>
                <span className="ok-box">Ligada.</span>
                <label className="field">Para desligar, confirme sua senha<input className="input" type="password" required value={disablePassword} onChange={(event) => setDisablePassword(event.target.value)} /></label>
                {twoFactor.feedback}
                <button className="btn" style={{ alignSelf: "flex-start" }} disabled={twoFactor.busy}>Desligar</button>
              </form>
            ) : totpSetup ? (
              <form style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={async (event) => {
                event.preventDefault();
                if (await twoFactor.run(() => api.post("/api/conta/2fa/ativar", { code: totpCode }), "Verificação em duas etapas ligada.")) {
                  setTotpSetup(null);
                  refreshMe();
                }
              }}>
                <span style={{ fontSize: 14 }}>1. No aplicativo, toque em adicionar e leia este QR Code:</span>
                <QrCode value={totpSetup.uri} size={180} label="QR Code para o aplicativo autenticador" />
                <span className="hint">Não consegue ler? Digite a chave: <code style={{ wordBreak: "break-all" }}>{totpSetup.secret}</code></span>
                <label className="field">2. Digite o código que apareceu<input className="input" inputMode="numeric" maxLength={6} pattern="\d{6}" required style={{ width: 160 }} value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, ""))} /></label>
                {twoFactor.feedback}
                <button className="btn btn-dark" style={{ alignSelf: "flex-start" }} disabled={twoFactor.busy}>Ligar</button>
              </form>
            ) : (
              <>
                {twoFactor.feedback}
                <button className="btn btn-dark" style={{ alignSelf: "flex-start" }} onClick={() => twoFactor.run(async () => setTotpSetup(await api.post("/api/conta/2fa/iniciar")), "Siga os passos abaixo.")}>Configurar</button>
              </>
            )}
          </section>
        </div>

        <div className="side" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="panel" aria-label="Sessões">
            <h2>Onde você está conectada</h2>
            {sessions.map((session, index) => (
              <div key={index} style={{ fontSize: 14, display: "flex", flexDirection: "column", gap: 2 }}>
                <strong>{deviceName(session.userAgent)}{session.current ? " · este aparelho" : ""}</strong>
                <span className="muted" style={{ fontSize: 12 }}>Último acesso {new Date(session.lastSeenAt).toLocaleString("pt-BR")}</span>
              </div>
            ))}
            {sessionState.feedback}
            {sessions.length > 1 && (
              <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => sessionState.run(async () => { await api.post("/api/conta/sessoes/encerrar-outras"); await loadSessions(); }, "Outras sessões encerradas.")}>Sair de todos os outros aparelhos</button>
            )}
          </section>

          <section className="panel" aria-label="Backup">
            <h2>Backup</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Baixa um arquivo com cardápio, configurações e pedidos. Guarde em lugar seguro: ele tem dados das clientes.</p>
            <a className="btn btn-sm" style={{ alignSelf: "flex-start" }} href="/api/admin/backup" download>Baixar backup</a>
          </section>

          <form className="panel" aria-label="Apagar dados de cliente" onSubmit={async (event) => {
            event.preventDefault();
            if (!window.confirm("Apagar nome, telefone e endereço desta cliente em todos os pedidos? Não dá para desfazer.")) return;
            if (await privacy.run(async () => {
              const result = await api.post<{ orders: number }>("/api/admin/clientes/apagar", { phone: customerPhone });
              privacy.setMessage({ kind: "ok", text: `Dados apagados em ${result.orders} pedido(s).` });
            })) setCustomerPhone("");
          }}>
            <h2>Apagar dados de uma cliente</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Para quando uma cliente pedir, como manda a LGPD. Os valores dos pedidos continuam no resumo.</p>
            <label className="field">WhatsApp da cliente<input className="input" inputMode="tel" required value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} /></label>
            {privacy.feedback}
            <button className="btn btn-sm" style={{ alignSelf: "flex-start", color: "var(--danger)" }} disabled={privacy.busy}>Apagar dados</button>
          </form>
        </div>
      </div>
    </>
  );
}
