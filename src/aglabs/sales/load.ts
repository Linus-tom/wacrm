// AG LABS: reads what computeInsights needs, through the caller's client
// (RLS keeps it inside the account; the account filter is explicit too).
// Bounded queries: the briefing must stay fast on big accounts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { INTENT_WORDS, WINDOW_DAYS, computeInsights, type ConversationRow, type DealRow, type Insights } from "./insights";

const DAY = 86_400_000;
const MAX_DEALS = 1000;
const MAX_CONVERSATIONS = 1000;
const MAX_INTENT = 300;

type Contact = { id: string; name: string | null; phone: string | null } | null;
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export async function loadInsights(db: SupabaseClient, accountId: string, now = new Date()): Promise<Insights> {
  const windowStart = new Date(now.getTime() - Math.max(WINDOW_DAYS, 400) * DAY).toISOString();
  const intentStart = new Date(now.getTime() - 14 * DAY).toISOString();
  const intentFilter = INTENT_WORDS.map((w) => `content_text.ilike.%${w}%`).join(",");

  const [deals, stages, conversations, intent] = await Promise.all([
    db
      .from("deals")
      .select(
        "id, title, value, currency, status, stage_id, pipeline_id, conversation_id, created_at, updated_at, closed_at, expected_close_date, contact:contacts(id, name, phone)"
      )
      .eq("account_id", accountId)
      // Open deals of any age; closed ones only as far back as reactivation looks.
      .or(`status.eq.open,updated_at.gte.${windowStart}`)
      .order("updated_at", { ascending: false })
      .limit(MAX_DEALS),
    db.from("pipeline_stages").select("id, name, position, pipeline_id, pipeline:pipelines!inner(account_id)").eq("pipeline.account_id", accountId),
    db
      .from("conversations")
      .select("id, status, last_message_text, last_message_at, last_inbound_at, last_reply_at, contact:contacts(id, name, phone)")
      .eq("account_id", accountId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(MAX_CONVERSATIONS),
    db
      .from("messages")
      .select("conversation_id, conversation:conversations!inner(account_id)")
      .eq("conversation.account_id", accountId)
      .eq("sender_type", "customer")
      .gte("created_at", intentStart)
      .or(intentFilter)
      .limit(MAX_INTENT),
  ]);
  for (const r of [deals, stages, conversations, intent]) if (r.error) throw r.error;

  const byPipeline = new Map<string, { id: string; name: string; position: number }[]>();
  for (const s of stages.data ?? []) {
    const list = byPipeline.get(s.pipeline_id) ?? [];
    list.push({ id: s.id, name: s.name, position: s.position });
    byPipeline.set(s.pipeline_id, list);
  }
  const stageInfo = new Map<string, { name: string; position: number; total: number }>();
  for (const list of byPipeline.values()) {
    list.sort((a, b) => a.position - b.position);
    list.forEach((s, i) => stageInfo.set(s.id, { name: s.name, position: i, total: list.length }));
  }

  const dealRows: DealRow[] = (deals.data ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    value: Number(d.value) || 0,
    currency: d.currency,
    status: d.status,
    stage: stageInfo.get(d.stage_id) ?? null,
    contact: one(d.contact as Contact | Contact[]),
    conversationId: d.conversation_id,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    closedAt: d.closed_at,
    expectedCloseDate: d.expected_close_date,
  }));
  const convRows: ConversationRow[] = (conversations.data ?? []).map((c) => ({
    id: c.id,
    status: c.status,
    contact: one(c.contact as Contact | Contact[]),
    lastMessageText: c.last_message_text,
    lastMessageAt: c.last_message_at,
    lastInboundAt: c.last_inbound_at,
    lastReplyAt: c.last_reply_at,
  }));

  return computeInsights({
    now,
    deals: dealRows,
    conversations: convRows,
    intentConversationIds: [...new Set((intent.data ?? []).map((m) => m.conversation_id as string))],
  });
}

// Each assistant message reads the facts again; a short cache per account
// keeps a conversation from repeating the same queries every few seconds.
const TTL_MS = 60_000;
const MAX_CACHED = 200;
const cache = new Map<string, { at: number; value: Promise<Insights> }>();

export function loadInsightsCached(db: SupabaseClient, accountId: string): Promise<Insights> {
  const hit = cache.get(accountId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = loadInsights(db, accountId);
  value.catch(() => cache.delete(accountId));
  cache.set(accountId, { at: Date.now(), value });
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string);
  return value;
}
