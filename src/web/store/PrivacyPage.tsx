import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { BackIcon } from "../ui/icons";

export function PrivacyPage() {
  const [data, setData] = useState<{ name: string; text: string } | null>(null);

  useEffect(() => {
    api.get<{ name: string; text: string }>("/api/privacidade").then(setData).catch(() => setData({ name: "", text: "" }));
  }, []);

  const fallback =
    "Usamos seu nome, WhatsApp e endereço só para preparar e entregar o seu pedido e falar com você sobre ele. " +
    "Não vendemos nem compartilhamos seus dados. Para pedir a remoção dos seus dados, fale com a loja pelo WhatsApp.";

  return (
    <div className="checkout">
      <header className="page-head">
        <Link to="/" className="icon-btn" aria-label="Voltar ao cardápio"><BackIcon /></Link>
        <h1 className="display">Privacidade</h1>
      </header>
      <article style={{ padding: 20, lineHeight: 1.6, whiteSpace: "pre-line" }}>
        {data ? data.text.trim() || fallback : "Carregando…"}
      </article>
    </div>
  );
}
