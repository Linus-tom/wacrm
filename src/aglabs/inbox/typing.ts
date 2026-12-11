// AG LABS: the customer sees "digitando…" while a person types a reply in
// the inbox. Throttled per conversation; best-effort and silent.
export const TYPING_PING_MS = 8_000;

const lastPing = new Map<string, number>();

export function shouldPingTyping(conversationId: string, now = Date.now()): boolean {
  const last = lastPing.get(conversationId) ?? 0;
  if (now - last < TYPING_PING_MS) return false;
  lastPing.set(conversationId, now);
  return true;
}

/** Call on every keystroke with text; sends at most one ping per interval. */
export function notifyTyping(conversationId: string, text: string): void {
  if (!text.trim() || !shouldPingTyping(conversationId)) return;
  void fetch("/api/aglabs/inbox/typing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId }),
    keepalive: true,
  }).catch(() => undefined);
}
