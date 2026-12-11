import type { AccountContext } from "@/lib/auth/account";
import {
  ACTIVE_STATUSES, HANDOFF_LIMIT, ORDER_PAGE_SIZE, QUEUE_STAGES, TERMINAL_STATUSES,
  type OrderCursor, type OrderStatus, type QueueStage,
  orderBusinessDay, writeOrderCursor,
} from "./domain";

const ORDER_COLUMNS = "id,reference,conversation_id,status,customer_name,summary,fulfillment,amount_cents,currency,agent_closed,placed_at,source_updated_at,finalized_at,source_revision,origin";

export interface OrderSnapshot {
  id: string;
  reference: string;
  conversation_id: string | null;
  status: OrderStatus;
  customer_name: string | null;
  summary: string | null;
  fulfillment: "delivery" | "pickup" | null;
  amount_cents: number | null;
  currency: string | null;
  agent_closed: boolean;
  placed_at: string;
  finalized_at: string | null;
  source_updated_at: string;
  /** Optimistic lock for edits of native orders. */
  source_revision: number;
  /** "crm": created in Tom CRM (editable); "external": imported (read-only). */
  origin: "crm" | "external";
}

export interface OrderHandoff {
  conversation_id: string;
  state: "called" | "claimed";
  source_updated_at: string;
  conversation: { contact: { name: string | null } | null } | null;
}

export type OrdersView = { kind: "queue"; stage?: QueueStage; status?: OrderStatus }
  | { kind: "history" }
  | { kind: "conversation"; conversationId: string };

// Scope every read explicitly to the caller AND use the user client, preserving
// DB-side authorization on revocation or if another caller forgets to gate it.
export async function listOrders(account: AccountContext, view: OrdersView, cursor?: OrderCursor, limit = ORDER_PAGE_SIZE) {
  const { supabase, accountId } = account;
  const sortColumn = view.kind === "history" ? "finalized_at" : "placed_at";
  const query = supabase.from("aglabs_order_snapshots").select(ORDER_COLUMNS).eq("account_id", accountId);
  if (view.kind === "queue") {
    if (view.status) query.eq("status", view.status);
    else query.in("status", view.stage ? QUEUE_STAGES[view.stage] : ACTIVE_STATUSES);
  }
  if (view.kind === "history") {
    const { start, end } = orderBusinessDay();
    query.in("status", TERMINAL_STATUSES).gte("finalized_at", start).lt("finalized_at", end);
  }
  if (view.kind === "conversation") query.eq("conversation_id", view.conversationId);
  if (cursor) {
    // cursor.at and cursor.id were parsed against strict whitelists in domain.ts.
    query.or(`${sortColumn}.lt.${cursor.at},and(${sortColumn}.eq.${cursor.at},id.lt.${cursor.id})`);
  }
  const capped = Math.min(ORDER_PAGE_SIZE, Math.max(1, limit));
  const { data, error } = await query.order(sortColumn, { ascending: false })
    .order("id", { ascending: false }).limit(capped + 1)
    .abortSignal(AbortSignal.timeout(4_000)).overrideTypes<OrderSnapshot[], { merge: false }>();
  if (error) {
    console.error("[orders] projection read failed:", error.code);
    return { ok: false as const };
  }
  const rows = (data ?? []).slice(0, capped);
  const last = rows.at(-1);
  const at = last?.[sortColumn];
  return { ok: true as const, rows, next: last && at && (data?.length ?? 0) > capped
    ? writeOrderCursor({ at, id: last.id }) : undefined };
}

export async function findOrder(account: AccountContext, key: "id" | "reference", value: string) {
  const { data, error } = await account.supabase.from("aglabs_order_snapshots").select(ORDER_COLUMNS)
    .eq("account_id", account.accountId).eq(key, value).abortSignal(AbortSignal.timeout(4_000)).maybeSingle()
    .overrideTypes<OrderSnapshot | null, { merge: false }>();
  if (error) {
    console.error("[orders] detail read failed:", error.code);
    return { ok: false as const };
  }
  return { ok: true as const, row: data };
}

export async function listOrderHandoffs(account: AccountContext) {
  const { data, error } = await account.supabase.from("aglabs_order_handoffs").select(
    "conversation_id,state,source_updated_at,conversation:conversations!aglabs_order_handoffs_conversation_fk(contact:contacts!conversations_contact_id_fkey(name))",
  ).eq("account_id", account.accountId).in("state", ["called", "claimed"])
    .order("source_updated_at", { ascending: false }).order("conversation_id", { ascending: false })
    .limit(HANDOFF_LIMIT + 1).abortSignal(AbortSignal.timeout(4_000))
    .overrideTypes<OrderHandoff[], { merge: false }>();
  if (error) {
    console.error("[orders] handoff read failed:", error.code);
    return { ok: false as const };
  }
  return { ok: true as const, rows: (data ?? []).slice(0, HANDOFF_LIMIT), more: (data?.length ?? 0) > HANDOFF_LIMIT };
}

/** Orders placed in [start, end) for Tom's counts: status, mode and amount only. */
export async function ordersPlacedBetween(account: AccountContext, start: string, end: string, limit = 1000) {
  const { data, error, count } = await account.supabase.from("aglabs_order_snapshots")
    .select("status,fulfillment,amount_cents,currency", { count: "exact" })
    .eq("account_id", account.accountId).gte("placed_at", start).lt("placed_at", end)
    .limit(limit + 1).abortSignal(AbortSignal.timeout(4_000))
    .overrideTypes<Pick<OrderSnapshot, "status" | "fulfillment" | "amount_cents" | "currency">[], { merge: false }>();
  if (error || count === null) {
    console.error("[orders] count read failed:", error?.code ?? "missing_count");
    return { ok: false as const };
  }
  const rows = (data ?? []).slice(0, limit);
  // PostgREST may cap responses below limit + 1 (often at 1,000 rows).
  // Use the database count, otherwise a capped sample looks complete.
  return { ok: true as const, rows, more: count > rows.length };
}

/** Latest orders whose customer name contains `name` (the person typed it). */
export async function ordersOfCustomer(account: AccountContext, name: string, limit = 3) {
  const pattern = `%${name.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const { data, error } = await account.supabase.from("aglabs_order_snapshots")
    .select("reference,status,customer_name,fulfillment,placed_at")
    .eq("account_id", account.accountId).ilike("customer_name", pattern)
    .order("placed_at", { ascending: false }).limit(limit + 1).abortSignal(AbortSignal.timeout(4_000))
    .overrideTypes<Pick<OrderSnapshot, "reference" | "status" | "customer_name" | "fulfillment" | "placed_at">[], { merge: false }>();
  if (error) {
    console.error("[orders] customer read failed:", error.code);
    return { ok: false as const };
  }
  return { ok: true as const, rows: (data ?? []).slice(0, limit), more: (data?.length ?? 0) > limit };
}

