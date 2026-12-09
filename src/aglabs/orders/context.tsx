"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

const OrdersVisibility = createContext(false);
export const ORDERS_ACCESS_URL = "/api/aglabs/orders/access";

/**
 * Dashboard pages are static, so the entitlement is resolved per session on
 * the client (and again when the tab regains focus, for grants/revocations).
 * Only hides or shows navigation; the module routes check access themselves.
 */
export function OrdersVisibilityProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ userId: string | null; enabled: boolean }>({ userId: null, enabled: false });

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let controller: AbortController | null = null;
    const check = () => {
      controller?.abort();
      controller = new AbortController();
      fetch(ORDERS_ACCESS_URL, { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { enabled: false }))
        .then((body: { enabled?: unknown }) => { if (active) setState({ userId, enabled: body.enabled === true }); })
        .catch(() => { /* aborted or offline: keep the last known state */ });
    };
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  const enabled = !!userId && state.userId === userId && state.enabled;
  return <OrdersVisibility.Provider value={enabled}>{children}</OrdersVisibility.Provider>;
}

export function useShowOrders() {
  return useContext(OrdersVisibility);
}
