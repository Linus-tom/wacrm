// AG LABS: one color per order stage, so the queue reads at a glance (the
// lesson of the Rio Jardim panel): the card's stripe, its badge and its
// main button share the stage's color. A change waiting for the team is
// amber and wins over the stage, because it is the next thing to do.
// Colors are chosen to stay legible in both the light and the dark theme;
// bright hues carry dark text, deep hues white text.
import type { OrderStatus } from "./domain";

export type OrderTone =
  | "new" | "payment" | "accepted" | "production" | "ready" | "delivery" | "done" | "cancelled" | "change";

export const STATUS_TONE: Record<OrderStatus, OrderTone> = {
  recebido: "new",
  pagamento_pendente: "payment",
  confirmado: "accepted",
  em_producao: "production",
  pronto: "ready",
  saiu_para_entrega: "delivery",
  concluido: "done",
  cancelado: "cancelled",
};

interface ToneClasses {
  /** Soft label (stage badge). */
  badge: string;
  /** Solid main button of the card and of the detail. */
  button: string;
  /** Thin bar on top of the card. */
  stripe: string;
}

export const TONES: Record<OrderTone, ToneClasses> = {
  new: {
    badge: "bg-violet-500/15 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
    button: "bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400",
    stripe: "bg-violet-500",
  },
  payment: {
    badge: "bg-pink-500/15 text-pink-700 dark:bg-pink-400/15 dark:text-pink-300",
    button: "bg-pink-600 text-white hover:bg-pink-700 dark:bg-pink-500 dark:hover:bg-pink-400",
    stripe: "bg-pink-500",
  },
  accepted: {
    badge: "bg-blue-500/15 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
    button: "bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400",
    stripe: "bg-blue-500",
  },
  production: {
    badge: "bg-orange-500/15 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300",
    button: "bg-orange-400 text-orange-950 hover:bg-orange-300",
    stripe: "bg-orange-400",
  },
  ready: {
    badge: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    button: "bg-emerald-500 text-emerald-950 hover:bg-emerald-400",
    stripe: "bg-emerald-500",
  },
  delivery: {
    badge: "bg-cyan-500/15 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300",
    button: "bg-cyan-400 text-cyan-950 hover:bg-cyan-300",
    stripe: "bg-cyan-400",
  },
  done: {
    badge: "bg-muted text-muted-foreground",
    button: "bg-muted text-foreground hover:bg-muted/80",
    stripe: "bg-border",
  },
  cancelled: {
    badge: "bg-destructive/12 text-destructive",
    button: "bg-destructive text-white hover:bg-destructive/90",
    stripe: "bg-destructive/60",
  },
  change: {
    badge: "bg-amber-400/20 text-amber-800 dark:bg-amber-300/15 dark:text-amber-300",
    button: "bg-amber-400 text-amber-950 hover:bg-amber-300",
    stripe: "bg-amber-400",
  },
};

/** The tone of an order on the queue: a pending change comes first. */
export function orderTone(status: OrderStatus, pendingChange = false): OrderTone {
  return pendingChange && status !== "concluido" && status !== "cancelado" ? "change" : STATUS_TONE[status];
}
