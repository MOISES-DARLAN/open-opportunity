import { useState } from "react";
import { api } from "../api";

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api.post<{ ok?: boolean; needsCode?: boolean }>("/api/conta/entrar", {
        email,
        password,
        ...(needsCode ? { code } : {}),
      });
      if (result.needsCode) setNeedsCode(true);
      else onLoggedIn();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h1 className="display" style={{ fontSize: 26 }}>Entrar no painel</h1>
        {!needsCode ? (
          <>
            <label className="field">
              E-mail
              <input className="input" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label className="field">
              Senha
              <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
          </>
        ) : (
          <label className="field">
            Código do aplicativo autenticador
            <input
              className="input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            />
            <span className="hint">Abra o aplicativo autenticador e digite os 6 números.</span>
          </label>
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="btn btn-dark btn-lg" disabled={busy}>{busy ? "Entrando…" : needsCode ? "Confirmar" : "Entrar"}</button>
        <p className="hint" style={{ margin: 0 }}>Esqueceu a senha? Veja "Recuperar acesso" no guia de instalação.</p>
      </form>
    </div>
  );
}
