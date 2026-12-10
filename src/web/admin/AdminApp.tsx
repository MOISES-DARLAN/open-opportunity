import { useCallback, useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router";
import { ChartIcon, ListIcon, MoreIcon, ReceiptIcon } from "../ui/icons";
import { api, imageUrl } from "../api";
import { AdminProvider, useAdmin } from "./AdminContext";
import { LoginPage } from "./LoginPage";
import { SetupWizard } from "./SetupWizard";
import { OrdersPage } from "./OrdersPage";
import { MenuAdminPage } from "./MenuAdminPage";
import { DeliveryPage } from "./DeliveryPage";
import { HoursPage } from "./HoursPage";
import { StoreSettingsPage } from "./StoreSettingsPage";
import { SummaryPage } from "./SummaryPage";
import { AccountPage } from "./AccountPage";
import { PrintPage } from "./PrintPage";
import { ImportPage } from "./ImportPage";

type Gate = { state: "loading" } | { state: "setup" } | { state: "login" } | { state: "in"; email: string; totpEnabled: boolean };

export function AdminApp() {
  const [gate, setGate] = useState<Gate>({ state: "loading" });

  const check = useCallback(async () => {
    try {
      const setup = await api.get<{ needsSetup: boolean }>("/api/conta/setup");
      if (setup.needsSetup) return setGate({ state: "setup" });
      const me = await api.get<{ email: string; totpEnabled: boolean }>("/api/conta/eu");
      setGate({ state: "in", email: me.email, totpEnabled: me.totpEnabled });
    } catch {
      setGate({ state: "login" });
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(() => {
    if (document.querySelector('link[rel="manifest"]')) return;
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = "/painel.webmanifest";
    document.head.appendChild(link);
  }, []);

  const lost = useCallback(() => setGate({ state: "login" }), []);

  if (gate.state === "loading") return <div className="loading">Carregando painel…</div>;
  if (gate.state === "setup") return <SetupWizard onAccountCreated={check} />;
  if (gate.state === "login") return <LoginPage onLoggedIn={check} />;

  return (
    <AdminProvider email={gate.email} totpEnabled={gate.totpEnabled} refreshMe={check} onSessionLost={lost}>
      <Routes>
        <Route path="configurar" element={<SetupWizard onAccountCreated={check} startAtStore />} />
        <Route path="imprimir/:id" element={<PrintPage />} />
        <Route element={<AdminLayout onLogout={lost} />}>
          <Route index element={<Navigate to="pedidos" replace />} />
          <Route path="pedidos" element={<OrdersPage />} />
          <Route path="cardapio" element={<MenuAdminPage />} />
          <Route path="cardapio/importar" element={<ImportPage />} />
          <Route path="entrega" element={<DeliveryPage />} />
          <Route path="horarios" element={<HoursPage />} />
          <Route path="loja" element={<StoreSettingsPage />} />
          <Route path="resumo" element={<SummaryPage />} />
          <Route path="conta" element={<AccountPage />} />
          <Route path="*" element={<Navigate to="pedidos" replace />} />
        </Route>
      </Routes>
    </AdminProvider>
  );
}

function AdminLayout({ onLogout }: { onLogout: () => void }) {
  const { settings, orders } = useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!more) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setMore(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [more]);
  const pending = orders.filter((order) => order.status === "aguardando_pagamento" || order.status === "confirmado").length;
  const logo = imageUrl(settings?.logoKey ?? null);

  const logout = async () => {
    await api.post("/api/conta/sair").catch(() => undefined);
    onLogout();
    navigate("/painel");
  };

  const link = ({ isActive }: { isActive: boolean }) => (isActive ? "active" : undefined);
  const moreActive = ["/painel/entrega", "/painel/horarios", "/painel/loja", "/painel/conta"].some((path) => location.pathname.startsWith(path));

  return (
    <div className="admin">
      <nav className="admin-nav no-print" aria-label="Menu do painel">
        <div className="admin-brand">
          <span className="shop-logo">{logo ? <img src={logo} alt="" /> : (settings?.name ?? "L").slice(0, 1)}</span>
          <span>{settings?.name ?? "Painel"}</span>
        </div>
        <NavLink to="/painel/pedidos" className={link}>
          Pedidos {pending > 0 && <span className="badge">{pending}</span>}
        </NavLink>
        <NavLink to="/painel/cardapio" className={link}>Cardápio</NavLink>
        <NavLink to="/painel/entrega" className={link}>Entrega e frete</NavLink>
        <NavLink to="/painel/horarios" className={link}>Horários</NavLink>
        <NavLink to="/painel/loja" className={link}>Loja e aparência</NavLink>
        <NavLink to="/painel/resumo" className={link}>Resumo do dia</NavLink>
        <NavLink to="/painel/conta" className={link}>Conta e avisos</NavLink>
        <span className="spacer" />
        <a href="/" target="_blank" rel="noopener">Ver meu site</a>
        <button className="logout" onClick={logout}>Sair</button>
      </nav>
      <header className="admin-top no-print">
        <span className="shop-logo">{logo ? <img src={logo} alt="" /> : (settings?.name ?? "L").slice(0, 1)}</span>
        <span className="admin-top-name">{settings?.name ?? "Painel"}</span>
        <a href="/" target="_blank" rel="noopener" className="btn btn-sm">Ver meu site</a>
      </header>
      <main className="admin-main">
        <Outlet />
      </main>
      <nav className="admin-tabs no-print" aria-label="Menu do painel no celular">
        <NavLink to="/painel/pedidos" className={link} onClick={() => setMore(false)}>
          <span className="tab-icon"><ReceiptIcon size={22} />{pending > 0 && <span className="badge">{pending}</span>}</span>
          Pedidos
        </NavLink>
        <NavLink to="/painel/cardapio" className={link} onClick={() => setMore(false)}><ListIcon size={22} />Cardápio</NavLink>
        <NavLink to="/painel/resumo" className={link} onClick={() => setMore(false)}><ChartIcon size={22} />Resumo</NavLink>
        <button type="button" className={moreActive || more ? "active" : undefined} aria-expanded={more} aria-controls="menu-mais" onClick={() => setMore(!more)}>
          <MoreIcon size={22} />Mais
        </button>
      </nav>
      {more && (
        <div className="more-backdrop no-print" onClick={() => setMore(false)}>
          <div className="more-sheet" id="menu-mais" role="dialog" aria-label="Mais opções" onClick={(event) => event.stopPropagation()}>
            <NavLink to="/painel/entrega" className={link} onClick={() => setMore(false)}>Entrega e frete</NavLink>
            <NavLink to="/painel/horarios" className={link} onClick={() => setMore(false)}>Horários e dias fechados</NavLink>
            <NavLink to="/painel/loja" className={link} onClick={() => setMore(false)}>Loja e aparência</NavLink>
            <NavLink to="/painel/conta" className={link} onClick={() => setMore(false)}>Conta e avisos</NavLink>
            <NavLink to="/painel/cardapio/importar" className={link} onClick={() => setMore(false)}>Importar planilha</NavLink>
            <button type="button" className="logout" onClick={logout}>Sair</button>
          </div>
        </div>
      )}
    </div>
  );
}
