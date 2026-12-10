import { useEffect, useState } from "react";
import { formatMoney } from "../../shared/money";
import { api } from "../api";

interface Summary {
  orders: number;
  totalCents: number;
  top: { name: string; quantity: number; total: number }[];
}

interface AuditEntry {
  at: number;
  action: string;
  details: string;
}

const actionNames: Record<string, string> = {
  instalacao: "Loja instalada",
  login: "Entrou no painel",
  login_falhou: "Senha errada no login",
  senha_trocada: "Senha trocada",
  sessoes_encerradas: "Outras sessões encerradas",
  "2fa_ativada": "Verificação em duas etapas ligada",
  "2fa_desativada": "Verificação em duas etapas desligada",
  status_pedido: "Status de pedido",
  configuracoes: "Configurações",
  horarios: "Horários",
  zonas_entrega: "Bairros de entrega",
  categoria_criada: "Categoria criada",
  categoria_editada: "Categoria renomeada",
  categoria_apagada: "Categoria apagada",
  produto_criado: "Produto criado",
  produto_editado: "Produto editado",
  produto_apagado: "Produto apagado",
  grupo_criado: "Grupo de opções criado",
  grupo_editado: "Grupo de opções editado",
  grupo_apagado: "Grupo de opções apagado",
  imagem_enviada: "Imagem enviada",
  backup_exportado: "Backup baixado",
  dados_cliente_apagados: "Dados de cliente apagados",
  dias_especiais: "Dias fechados e horários especiais",
  avisos_ligados: "Avisos ligados num aparelho",
  avisos_desligados: "Avisos desligados num aparelho",
  cardapio_importado: "Cardápio importado por planilha",
  importacao_desfeita: "Importação desfeita",
  pix_cancelado_sozinho: "Pix não pago cancelado sozinho",
};

const fieldNames: Record<string, string> = {
  name: "nome",
  tagline: "frase",
  logoKey: "logo",
  coverKey: "capa",
  accent: "cor",
  whatsapp: "WhatsApp",
  address: "endereço",
  pixKeyType: "tipo da chave Pix",
  pixKey: "chave Pix",
  pixName: "recebedor do Pix",
  pixCity: "cidade do Pix",
  deliveryEnabled: "entrega",
  pickupEnabled: "retirada",
  payOnDeliveryCash: "dinheiro",
  payOnDeliveryCard: "cartão",
  minOrderCents: "pedido mínimo",
  freeDeliveryAboveCents: "frete grátis",
  etaText: "tempo de entrega",
  closedNow: "pausa",
  soldOutMode: "esgotados",
  privacyText: "privacidade",
  timezone: "fuso horário",
};

function readableDetails(action: string, details: string): string {
  if (action !== "configuracoes") return details;
  return details.split(/,\s*/).map((key) => fieldNames[key] ?? key).join(", ");
}

export function SummaryPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [log, setLog] = useState<AuditEntry[]>([]);

  useEffect(() => {
    api.get<Summary>("/api/admin/resumo").then(setSummary);
    api.get<AuditEntry[]>("/api/admin/auditoria").then(setLog);
  }, []);

  if (!summary) return <div className="loading">Carregando…</div>;
  const average = summary.orders ? Math.round(summary.totalCents / summary.orders) : 0;

  return (
    <>
      <div className="admin-title"><h1 className="display">Resumo do dia</h1></div>
      <div className="stats">
        <div className="panel stat"><span className="muted">Pedidos</span><strong>{summary.orders}</strong></div>
        <div className="panel stat"><span className="muted">Vendido</span><strong>{formatMoney(summary.totalCents)}</strong></div>
        <div className="panel stat"><span className="muted">Ticket médio</span><strong>{formatMoney(average)}</strong></div>
      </div>
      <section className="panel" aria-label="Mais vendidos">
        <h2>Mais vendidos hoje</h2>
        {summary.top.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Nenhuma venda ainda hoje.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Produto</th><th>Quantidade</th><th>Total</th></tr></thead>
            <tbody>{summary.top.map((row) => <tr key={row.name}><td>{row.name}</td><td>{row.quantity}</td><td>{formatMoney(row.total)}</td></tr>)}</tbody>
          </table>
        )}
      </section>
      <section className="panel" aria-label="Histórico">
        <h2>Histórico de ações</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Tudo o que foi mudado no painel fica registrado aqui.</p>
        <div style={{ overflowX: "auto" }}>
          <table className="table history-table">
            <thead><tr><th>Quando</th><th>Ação</th><th>Detalhe</th></tr></thead>
            <tbody>
              {log.map((entry, index) => (
                <tr key={index}>
                  <td style={{ whiteSpace: "nowrap" }}>{new Date(entry.at).toLocaleString("pt-BR")}</td>
                  <td>{actionNames[entry.action] ?? entry.action}</td>
                  <td className="muted">{readableDetails(entry.action, entry.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
