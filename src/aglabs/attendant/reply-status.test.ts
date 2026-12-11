import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateAiAccountStatus } from '@/lib/ai/account-status-cache';
import { fetchAutoReplyStatus, invalidateManagedAgentStatus, MANAGED_STATUS_TTL_MS } from './reply-status';

const NATIVE_ON = { configured: true, is_active: true, auto_reply_enabled: true };
const NATIVE_OFF = { configured: false };

function routes(native: object, attendant: object | null, attendantOk = true) {
  return vi.fn(async (url: string) => {
    if (url === '/api/ai/config') return { ok: true, json: async () => native } as Response;
    if (url === '/api/aglabs/attendant') return { ok: attendantOk, json: async () => ({ attendant }) } as Response;
    throw new Error(`unexpected ${url}`);
  });
}

let clock = 0;
const now = () => clock;

beforeEach(() => {
  invalidateAiAccountStatus();
  invalidateManagedAgentStatus();
  clock = 1_000;
});

describe('fetchAutoReplyStatus', () => {
  it('uses the native AI when it is on, without asking for the managed agent', async () => {
    const f = routes(NATIVE_ON, null);
    expect(await fetchAutoReplyStatus('a', f as unknown as typeof fetch, now)).toEqual({ autoReplyOn: true });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('counts an enabled, unpaused managed agent', async () => {
    const f = routes(NATIVE_OFF, { enabled: true, paused: false });
    expect(await fetchAutoReplyStatus('a', f as unknown as typeof fetch, now)).toEqual({ autoReplyOn: true });
  });

  it('ignores a paused, disabled or missing managed agent', async () => {
    for (const attendant of [{ enabled: true, paused: true }, { enabled: false, paused: false }, null]) {
      invalidateAiAccountStatus();
      invalidateManagedAgentStatus();
      const f = routes(NATIVE_OFF, attendant);
      expect(await fetchAutoReplyStatus('a', f as unknown as typeof fetch, now)).toEqual({ autoReplyOn: false });
    }
  });

  it('fails closed and caches only successful answers', async () => {
    const failing = routes(NATIVE_OFF, null, false);
    expect(await fetchAutoReplyStatus('a', failing as unknown as typeof fetch, now)).toEqual({ autoReplyOn: false });
    const f = routes(NATIVE_OFF, { enabled: true, paused: false });
    expect(await fetchAutoReplyStatus('a', f as unknown as typeof fetch, now)).toEqual({ autoReplyOn: true });
    clock += MANAGED_STATUS_TTL_MS - 1;
    await fetchAutoReplyStatus('a', f as unknown as typeof fetch, now);
    expect(f.mock.calls.filter(([u]) => u === '/api/aglabs/attendant')).toHaveLength(1);
  });
});
