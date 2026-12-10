// AG LABS: lean navigation for Modo Assistente (assistente-sidebar.tsx).
// The assistant and the customer-service agent have their own rows at the
// foot of the sidebar (assistant-nav.tsx).
import { ORDERS_PATH } from "./orders/paths";
import {
  Home,
  CalendarDays,
  Package,
  MessageSquare,
  Users,
  GitBranch,
  Zap,
  Radio,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { AccountModule } from "./modules/account-modules";

export interface AssistenteNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other routes that light up this item. */
  also?: string[];
}

export const ASSISTENTE_NAV: AssistenteNavItem[] = [
  { href: "/inicio", label: "Início", icon: Home, also: ["/dashboard"] },
  { href: "/inbox", label: "Conversas", icon: MessageSquare },
  { href: "/contacts", label: "Contatos", icon: Users },
  { href: "/pipelines", label: "Funil", icon: GitBranch },
  {
    href: "/automacoes",
    label: "Automações",
    icon: Zap,
    also: ["/automations", "/flows", "/agents"],
  },
  { href: "/broadcasts", label: "Campanhas", icon: Radio },
];

/** Menu items of the company's modules (docs/aglabs/MODULOS.md), shown
 *  right after Conversas in both modes when the company has the module. */
export const MODULE_NAV: Partial<Record<AccountModule, AssistenteNavItem>> = {
  orders: { href: ORDERS_PATH, label: "Pedidos", icon: Package },
  agenda: { href: "/agenda", label: "Agenda", icon: CalendarDays },
};

/** `items` with the modules' entries after Conversas, in registry order. */
export function withModuleNav<T extends { href: string }>(
  items: T[],
  modules: readonly AccountModule[],
  toItem: (item: AssistenteNavItem) => T
): T[] {
  const extra = (Object.keys(MODULE_NAV) as AccountModule[])
    .filter((m) => modules.includes(m))
    .map((m) => toItem(MODULE_NAV[m]!));
  if (!extra.length) return items;
  const at = items.findIndex((item) => item.href === "/inbox") + 1;
  return [...items.slice(0, at), ...extra, ...items.slice(at)];
}

export const ASSISTENTE_BOTTOM_NAV: AssistenteNavItem[] = [
  { href: "/settings", label: "Configurações", icon: Settings },
];

const ASSISTENTE_TITLES: Record<string, string> = {
  "/inicio": "Início",
  "/agenda": "Agenda",
  "/assistente/conectar": "Conectar IA",
  "/assistente": "Assistente",
  "/automacoes": "Automações",
  "/agente": "Agente de atendimento",
  "/dashboard": "Visão geral",
  "/inbox": "Conversas",
  [ORDERS_PATH]: "Pedidos",
  "/contacts": "Contatos",
  "/pipelines": "Funil",
  "/broadcasts": "Campanhas",
  "/automations": "Automações",
  "/flows": "Fluxos",
  "/agents": "Agentes de atendimento",
  "/settings": "Configurações",
};

export function isRouteWithin(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function assistenteTitle(pathname: string): string | undefined {
  return Object.entries(ASSISTENTE_TITLES).find(([route]) => isRouteWithin(pathname, route))?.[1];
}
