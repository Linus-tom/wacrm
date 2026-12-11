// AG LABS: Pedidos nativo (migração 9038). The CRM itself is the order
// source: the team creates and moves orders in the panel, the AG LABS agent
// registers them over MCP. Both go through the same validation and the same
// two RPCs, executed with the service client after the caller was checked
// (session + role + module, or the agent's key). Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ORDER_STATUSES, type OrderStatus } from "./domain";

export const MAX_CUSTOMER = 120;
export const MAX_SUMMARY = 500;
/** R$ 1.000.000,00: a typo guard, not a business rule. */
export const MAX_AMOUNT_CENTS = 100_000_000;

export type Fulfillment = "delivery" | "pickup";

export interface OrderFields {
  customerName: string | null;
  summary: string;
  fulfillment: Fulfillment | null;
  amountCents: number | null;
}

export class OrderInputError extends Error {}

function text(value: unknown, max: number, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new OrderInputError(`${field} inválido.`);
  const v = value.replace(/\s+\n/g, "\n").trim();
  if (v.length > max) throw new OrderInputError(`${field}: no máximo ${max} caracteres.`);
  return v || null;
}

/** "45", "45,9", "1.234,50", "R$ 12,00", 4590 (cents only when integer from code). */
export function parseAmount(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) throw new OrderInputError("Valor inválido.");
    const cents = Math.round(value * 100);
    if (cents > MAX_AMOUNT_CENTS) throw new OrderInputError("Valor muito alto.");
    return cents;
  }
  if (typeof value !== "string") throw new OrderInputError("Valor inválido.");
  const raw = value.replace(/r\$|\s/gi, "");
  if (!raw) return null;
  const normalized = /,\d{1,2}$/.test(raw)
    ? raw.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(raw)
      ? raw.replace(/\./g, "")
      : raw.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) throw new OrderInputError("Valor inválido. Use, por exemplo, 45,90.");
  const cents = Math.round(Number(normalized) * 100);
  if (cents > MAX_AMOUNT_CENTS) throw new OrderInputError("Valor muito alto.");
  return cents;
}

export function parseFulfillment(value: unknown): Fulfillment | null {
  if (value === undefined || value === null || value === "") return null;
  if (value === "delivery" || value === "entrega") return "delivery";
  if (value === "pickup" || value === "retirada") return "pickup";
  throw new OrderInputError("Use entrega ou retirada.");
}

export function parseStatus(value: unknown): OrderStatus {
  if (typeof value === "string" && Object.hasOwn(ORDER_STATUSES, value)) return value as OrderStatus;
  throw new OrderInputError("Etapa inválida.");
}

export function parseFields(input: Record<string, unknown>): OrderFields {
  const summary = text(input.summary, MAX_SUMMARY, "Resumo");
  if (!summary) throw new OrderInputError("Descreva o pedido.");
  return {
    customerName: text(input.customerName, MAX_CUSTOMER, "Cliente"),
    summary,
    fulfillment: parseFulfillment(input.fulfillment),
    amountCents: parseAmount(input.amount),
  };
}

export async function createOrder(
  db: SupabaseClient,
  args: {
    accountId: string;
    conversationId: string | null;
    /** The customer, when known without a conversation (the agent's test chat). */
    contactId?: string | null;
    fields: OrderFields;
    status?: OrderStatus;
    /** Registered by the AG LABS agent (shown as such on the card). */
    byAgent: boolean;
  },
): Promise<{ id: string; reference: string }> {
  const status = args.status ?? "recebido";
  if (status === "concluido" || status === "cancelado") throw new OrderInputError("Um pedido novo começa numa etapa aberta.");
  const { data, error } = await db.rpc("aglabs_order_create", {
    p_account_id: args.accountId,
    p_conversation_id: args.conversationId,
    p_contact_id: args.contactId ?? null,
    p_customer_name: args.fields.customerName,
    p_summary: args.fields.summary,
    p_fulfillment: args.fields.fulfillment,
    p_amount_cents: args.fields.amountCents,
    p_status: status,
    p_agent_closed: args.byAgent,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; reference: string } | undefined;
  if (!row?.id) throw new Error("aglabs_order_create returned no row");
  return row;
}

export type UpdateResult = "updated" | "not_found" | "stale" | "external";

export async function updateOrder(
  db: SupabaseClient,
  args: { accountId: string; orderId: string; expectedRevision: number; status: OrderStatus; fields: OrderFields },
): Promise<UpdateResult> {
  const { data, error } = await db.rpc("aglabs_order_update", {
    p_account_id: args.accountId,
    p_order_id: args.orderId,
    p_expected_revision: args.expectedRevision,
    p_status: args.status,
    p_customer_name: args.fields.customerName,
    p_summary: args.fields.summary,
    p_fulfillment: args.fields.fulfillment,
    p_amount_cents: args.fields.amountCents,
  });
  if (error) throw error;
  return data as UpdateResult;
}

/** Team members who see new orders (agent and up), at most 20. */
export async function orderRecipients(db: SupabaseClient, accountId: string): Promise<string[]> {
  const { data, error } = await db
    .from("profiles")
    .select("user_id")
    .eq("account_id", accountId)
    .in("account_role", ["owner", "admin", "agent"])
    .limit(20);
  if (error) throw error;
  return (data ?? []).map((r) => r.user_id as string);
}

export async function notifyNewOrder(
  db: SupabaseClient,
  args: {
    accountId: string;
    conversationId: string | null;
    contactId: string | null;
    agentName: string;
    reference: string;
    customer: string;
    summary: string;
  },
) {
  const recipients = await orderRecipients(db, args.accountId);
  if (!recipients.length) return;
  const short = args.summary.replace(/\s+/g, " ").trim();
  const body = `${args.agentName} registrou o pedido ${args.reference} de ${args.customer}: ${
    short.length > 140 ? `${short.slice(0, 139)}…` : short
  }`;
  const { error } = await db.from("notifications").insert(
    recipients.map((userId) => ({
      account_id: args.accountId,
      user_id: userId,
      type: "order_created",
      conversation_id: args.conversationId,
      contact_id: args.contactId,
      actor_user_id: null,
      title: "Novo pedido",
      body,
    })),
  );
  if (error) throw error;
}
