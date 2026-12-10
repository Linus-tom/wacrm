import { cache } from "react";
import { hasAccountModule, moduleSwitchedOn } from "@/aglabs/modules/account-modules";
import {
  type AccountContext,
  ForbiddenError,
  getCurrentAccount,
  UnauthorizedError,
} from "@/lib/auth/account";

/** The server switch (TOMCRM_ORDERS_ENABLED), from the module registry. */
export function ordersEnabled(): boolean {
  return moduleSwitchedOn("orders");
}

export async function canReadOrders(account: AccountContext): Promise<boolean> {
  return ordersEnabled() && await hasAccountModule(account, "orders");
}

type OrdersAccess = { status: "allowed"; account: AccountContext }
  | { status: "signed-out" | "unavailable" };

// Per request, reused by the page and its layout. Never a cache between users.
export const getOrdersAccess = cache(async (): Promise<OrdersAccess> => {
  if (!ordersEnabled()) return { status: "unavailable" };
  try {
    const account = await getCurrentAccount();
    return await canReadOrders(account) ? { status: "allowed", account } : { status: "unavailable" };
  } catch (error) {
    if (error instanceof UnauthorizedError) return { status: "signed-out" };
    if (error instanceof ForbiddenError) return { status: "unavailable" };
    throw error;
  }
});
