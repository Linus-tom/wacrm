// AG LABS: is anything answering this company's WhatsApp on its own? The
// inbox control ("Assumir" / "Retomar IA") asks this. Upstream only knows the
// native AI (/api/ai/config); a managed agent (Bia, Jasmim…) runs on its own
// switch, so without this the control stayed hidden and a conversation the
// agent handed off had no visible way back.
import { fetchAiAccountStatus, type AiAccountStatus } from '@/lib/ai/account-status-cache';

export const MANAGED_STATUS_TTL_MS = 30_000;

/** What the inbox shows about the AI that answers this company. */
export interface AutoReplyInfo extends AiAccountStatus {
  /** Managed agent's name (Bia…); null for the native agent, whose name
   *  the dashboard already has (useAssistant().agentName). */
  agentName: string | null;
}

type Managed = { on: boolean; name: string };

const cache = new Map<string, { value: Managed | null; expiresAt: number }>();

export function invalidateManagedAgentStatus(accountId?: string): void {
  if (accountId) cache.delete(accountId);
  else cache.clear();
}

async function managedAgent(accountId: string, fetchImpl: typeof fetch, now: () => number): Promise<Managed | null> {
  const hit = cache.get(accountId);
  if (hit && hit.expiresAt > now()) return hit.value;
  const res = await fetchImpl('/api/aglabs/attendant', { cache: 'no-store' });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    attendant?: {
      name?: string;
      enabled?: boolean;
      paused?: boolean;
      blockingAutomations?: string[];
    } | null;
  };
  const a = body?.attendant;
  // A message-level automation makes the agent stand down (auto-reply.ts).
  const value = a
    ? {
        on: !!(a.enabled && !a.paused && !(a.blockingAutomations ?? []).length),
        name: a.name || 'IA',
      }
    : null;
  cache.set(accountId, { value, expiresAt: now() + MANAGED_STATUS_TTL_MS });
  return value;
}

/** Native AI or managed agent answering automatically, with its name. Never throws. */
export async function fetchAutoReplyInfo(
  accountId: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<AutoReplyInfo> {
  const native = await fetchAiAccountStatus(accountId, fetchImpl, now);
  if (native.autoReplyOn) return { autoReplyOn: true, agentName: null };
  try {
    const managed = await managedAgent(accountId, fetchImpl, now);
    return managed?.on ? { autoReplyOn: true, agentName: managed.name } : { autoReplyOn: false, agentName: null };
  } catch {
    return { autoReplyOn: false, agentName: null };
  }
}

/** Native AI or managed agent answering automatically. Never throws. */
export async function fetchAutoReplyStatus(
  accountId: string,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<AiAccountStatus> {
  const { autoReplyOn } = await fetchAutoReplyInfo(accountId, fetchImpl, now);
  return { autoReplyOn };
}
