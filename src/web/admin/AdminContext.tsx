import { applyAccent } from "../theme";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { AdminOrder, StoreSettings } from "../../shared/types";
import { api, ApiError } from "../api";

export type AdminSettings = StoreSettings & { pixReady: boolean };

interface AdminState {
  email: string;
  totpEnabled: boolean;
  refreshMe: () => Promise<void>;
  settings: AdminSettings | null;
  setSettings: (settings: AdminSettings) => void;
  saveSettings: (changes: Partial<StoreSettings>) => Promise<AdminSettings>;
  orders: AdminOrder[];
  ordersError: string | null;
  refreshOrders: () => Promise<void>;
  replaceOrder: (order: AdminOrder) => void;
  freshIds: Set<number>;
  dismissFresh: (id: number) => void;
  soundOn: boolean;
  enableSound: () => void;
  onSessionLost: () => void;
}

const AdminContext = createContext<AdminState | null>(null);

function beep(context: AudioContext) {
  const now = context.currentTime;
  [0, 0.22].forEach((offset, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = index === 0 ? 880 : 1320;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now + offset);
    oscillator.stop(now + offset + 0.22);
  });
}

export function AdminProvider({ email, totpEnabled, refreshMe, onSessionLost, children }: {
  email: string;
  totpEnabled: boolean;
  refreshMe: () => Promise<void>;
  onSessionLost: () => void;
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [freshIds, setFreshIds] = useState<Set<number>>(new Set());
  const [soundOn, setSoundOn] = useState(false);
  const knownIds = useRef<Set<number> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const handleError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) onSessionLost();
      return error instanceof Error ? error.message : "Algo deu errado.";
    },
    [onSessionLost],
  );

  const refreshOrders = useCallback(async () => {
    try {
      const list = await api.get<AdminOrder[]>("/api/admin/pedidos");
      setOrdersError(null);
      setOrders(list);
      const ids = new Set(list.map((order) => order.id));
      if (knownIds.current) {
        const added = list.filter((order) => !knownIds.current!.has(order.id)).map((order) => order.id);
        if (added.length > 0) {
          setFreshIds((current) => new Set([...current, ...added]));
          if (audio.current) beep(audio.current);
        }
      }
      knownIds.current = ids;
    } catch (error) {
      setOrdersError(handleError(error));
    }
  }, [handleError]);

  useEffect(() => {
    api.get<AdminSettings>("/api/admin/configuracoes").then(setSettings).catch(handleError);
    refreshOrders();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshOrders();
    }, 10_000);
    const onVisible = () => document.visibilityState === "visible" && refreshOrders();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshOrders, handleError]);

  useEffect(() => {
    if (settings) applyAccent(settings.accent);
  }, [settings]);

  useEffect(() => {
    const waiting = freshIds.size;
    document.title = waiting > 0 ? `(${waiting}) Pedido novo · Painel` : "Painel da loja";
  }, [freshIds]);

  const value = useMemo<AdminState>(
    () => ({
      email,
      totpEnabled,
      refreshMe,
      settings,
      setSettings,
      saveSettings: async (changes) => {
        try {
          const saved = await api.put<AdminSettings>("/api/admin/configuracoes", changes);
          setSettings(saved);
          return saved;
        } catch (error) {
          throw new Error(handleError(error));
        }
      },
      orders,
      ordersError,
      refreshOrders,
      replaceOrder: (order) => setOrders((list) => list.map((candidate) => (candidate.id === order.id ? order : candidate))),
      freshIds,
      dismissFresh: (id) =>
        setFreshIds((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        }),
      soundOn,
      enableSound: () => {
        audio.current ??= new AudioContext();
        audio.current.resume();
        beep(audio.current);
        setSoundOn(true);
      },
      onSessionLost,
    }),
    [email, totpEnabled, refreshMe, settings, orders, ordersError, refreshOrders, freshIds, soundOn, onSessionLost, handleError],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminState {
  const value = useContext(AdminContext);
  if (!value) throw new Error("AdminProvider ausente");
  return value;
}
