// AG LABS: is anything answering this company's WhatsApp on its own? The
// inbox banner ("paused here / Resume", "Take over") asks this. Upstream only
// knows the native AI (/api/ai/config); a managed agent (Bia, Jasmim…) runs on
// its own switch, so without this the banner stayed hidden and a conversation
// the agent handed off had no visible way back.
import { fetchAiAccountStatus, type AiAccountStatus } from '@/lib/ai/account-status-cache';

export const MANAGED_STATUS_TTL_MS = 30_000;

const cache = new Map<string, { on: boolean; expiresAt: number }>();

export function invalidateManagedAgentStatus(accountId?: string): void {
  if (accountId) cache.delete(accountId);
  else cache.clear();
}

async function managedAgentAnswering(accountId: string, fetchImpl: typeof fetch, now: () => number) {
  const hit = cache.get(accountId);
  if (hit && hit.expiresAt > now()) return hit.on;
  const res = await fetchImpl('/api/aglabs/attendant', { cache: 'no-store' });
  if (!res.ok) return false;
  const body = (await res.json()) as { attendant?: { enabled?: boolean; paused?: boolean } | null };
  const on = !!(body?.attendant?.enabled && !body.attendant.paused);
  cache.set(accountId, { on, expiresAt: now() + MANAGED_STATUS_TTL_MS });
  return on;
}

/** Native AI or managed agent answering automatically. Never throws. */
export async function fetchAutoReplyStatus(
  accountId: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<AiAccountStatus> {
  const native = await fetchAiAccountStatus(accountId, fetchImpl, now);
  if (native.autoReplyOn) return native;
  try {
    return { autoReplyOn: await managedAgentAnswering(accountId, fetchImpl, now) };
  } catch {
    return { autoReplyOn: false };
  }
}
