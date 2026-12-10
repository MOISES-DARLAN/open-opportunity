import { applyAccent } from "../theme";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CartOptionInput, PublicStore } from "../../shared/types";
import { cartLineCents } from "../../shared/pricing";
import { api } from "../api";

export interface CartLine {
  key: string;
  productId: number;
  quantity: number;
  options: CartOptionInput[];
  note: string;
}

interface StoreState {
  store: PublicStore | null;
  error: string | null;
  reload: () => void;
  cart: CartLine[];
  addLine: (line: Omit<CartLine, "key">) => void;
  setQuantity: (key: string, quantity: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotalCents: number;
}

const StoreContext = createContext<StoreState | null>(null);
const cartStorageKey = "cardapio:carrinho:v1";

function readCart(): CartLine[] {
  try {
    const saved = JSON.parse(localStorage.getItem(cartStorageKey) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<PublicStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>(readCart);

  const reload = useCallback(() => {
    api
      .get<PublicStore>("/api/loja")
      .then((data) => {
        setStore(data);
        setError(null);
        applyAccent(data.settings.accent);
        document.title = data.settings.name;
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(reload, [reload]);

  useEffect(() => {
    localStorage.setItem(cartStorageKey, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (!store) return;
    const productIds = new Set(store.menu.products.filter((product) => product.available).map((product) => product.id));
    setCart((lines) => lines.filter((line) => productIds.has(line.productId)));
  }, [store]);

  const addLine = useCallback((line: Omit<CartLine, "key">) => {
    setCart((lines) => {
      const signature = JSON.stringify([line.productId, [...line.options].sort((a, b) => a.optionId - b.optionId), line.note.trim()]);
      const existing = lines.find(
        (candidate) =>
          JSON.stringify([candidate.productId, [...candidate.options].sort((a, b) => a.optionId - b.optionId), candidate.note.trim()]) === signature,
      );
      if (existing) {
        return lines.map((candidate) => (candidate === existing ? { ...candidate, quantity: Math.min(50, candidate.quantity + line.quantity) } : candidate));
      }
      return [...lines, { ...line, key: crypto.randomUUID() }];
    });
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setCart((lines) =>
      quantity <= 0 ? lines.filter((line) => line.key !== key) : lines.map((line) => (line.key === key ? { ...line, quantity: Math.min(50, quantity) } : line)),
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const value = useMemo<StoreState>(() => {
    const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
    const cartTotalCents = store
      ? cart.reduce((sum, line) => sum + cartLineCents(store.menu, line.productId, line.options, line.quantity), 0)
      : 0;
    return { store, error, reload, cart, addLine, setQuantity, clearCart, cartCount, cartTotalCents };
  }, [store, error, reload, cart, addLine, setQuantity, clearCart]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreState {
  const value = useContext(StoreContext);
  if (!value) throw new Error("StoreProvider ausente");
  return value;
}

export function optionsText(store: PublicStore, options: CartOptionInput[]): string {
  const names: string[] = [];
  for (const choice of options) {
    for (const group of store.menu.groups) {
      const option = group.options.find((candidate) => candidate.id === choice.optionId);
      if (option) names.push(choice.quantity > 1 ? `${choice.quantity}× ${option.name}` : option.name);
    }
  }
  return names.join(", ");
}
