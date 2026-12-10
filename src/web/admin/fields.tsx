import { useEffect, useState } from "react";
import { formatMoney, parseMoney } from "../../shared/money";
import type { PixKeyType } from "../../shared/types";

export const pixKeyLabels: Record<PixKeyType, string> = {
  phone: "Celular",
  cpf: "CPF",
  cnpj: "CNPJ",
  email: "E-mail",
  random: "Chave aleatória",
};

const palette = [
  { name: "Tomate", value: "#D9472B" },
  { name: "Verde", value: "#1F7A4D" },
  { name: "Azul", value: "#2F5BD3" },
  { name: "Roxo", value: "#7A3FC2" },
  { name: "Rosa", value: "#C2256E" },
  { name: "Grafite", value: "#17201B" },
];

export function ColorPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
      <legend style={{ fontSize: 13, fontWeight: 600, padding: "0 0 8px" }}>Cor principal</legend>
      <div className="swatches">
        {palette.map((color) => (
          <button
            key={color.value}
            type="button"
            className="swatch"
            aria-label={color.name}
            aria-pressed={value.toUpperCase() === color.value}
            style={{ background: color.value }}
            onClick={() => onChange(color.value)}
          />
        ))}
        <label className="btn btn-sm" title="Outra cor">
          Outra cor
          <input type="color" value={value} onChange={(event) => onChange(event.target.value.toUpperCase())} style={{ width: 28, height: 24, border: 0, padding: 0, background: "none" }} />
        </label>
      </div>
    </fieldset>
  );
}

export function MoneyInput({ cents, onChange, label, id }: { cents: number; onChange: (cents: number) => void; label: string; id?: string }) {
  const [text, setText] = useState(cents ? formatMoney(cents) : "");
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(cents ? formatMoney(cents) : "");
  }, [cents, editing]);
  return (
    <input
      id={id}
      onFocus={() => setEditing(true)}
      className="input"
      inputMode="decimal"
      aria-label={label}
      placeholder="R$ 0,00"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = parseMoney(event.target.value);
        if (parsed !== null) onChange(parsed);
        if (!event.target.value.trim()) onChange(0);
      }}
      onBlur={() => setEditing(false)}
    />
  );
}

export function useSaveState() {
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>, success = "Salvo.") => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "ok", text: success });
      return true;
    } catch (reason) {
      setMessage({ kind: "error", text: (reason as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const feedback = message ? (
    <div className={message.kind === "ok" ? "ok-box" : "error-box"} role={message.kind === "error" ? "alert" : "status"}>{message.text}</div>
  ) : null;
  return { busy, run, feedback, setMessage };
}

export function timeAgo(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `há ${hours} h`;
}

export function clock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
