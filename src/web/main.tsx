import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation, useNavigationType } from "react-router";
import "@fontsource-variable/inter";
import "@fontsource/bricolage-grotesque/800.css";
import "./styles.css";
import { StoreProvider } from "./store/StoreContext";
import { MenuPage } from "./store/MenuPage";
import { ProductPage } from "./store/ProductPage";
import { CheckoutPage } from "./store/CheckoutPage";
import { OrderPage } from "./store/OrderPage";
import { PrivacyPage } from "./store/PrivacyPage";
import { AdminApp } from "./admin/AdminApp";

function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  return null;
}

function Shop({ children }: { children: React.ReactNode }) {
  return <StoreProvider>{children}</StoreProvider>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/painel/*" element={<AdminApp />} />
        <Route path="/pedido/:code" element={<OrderPage />} />
        <Route path="/privacidade" element={<PrivacyPage />} />
        <Route path="/produto/:id" element={<Shop><ProductPage /></Shop>} />
        <Route path="/carrinho" element={<Shop><CheckoutPage /></Shop>} />
        <Route path="*" element={<Shop><MenuPage /></Shop>} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
