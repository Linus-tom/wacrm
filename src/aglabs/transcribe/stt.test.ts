import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { STT_MAX_BYTES, sttConfig, transcribeAudio, transcribeInboundAudio, voiceMessageText } from './stt';

const ACCOUNT = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-8888-4777-8666-555555555555';
const MEDIA = `/api/media/chat-media/account-${ACCOUNT}/inbound/voice.ogg`;

function fakeDb(blob: Blob | null = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/ogg' })) {
  const updates: unknown[] = [];
  const downloads: Array<[string, string]> = [];
  const db = {
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          downloads.push([bucket, path]);
          return blob ? { data: blob, error: null } : { data: null, error: new Error('missing') };
        },
      }),
    },
    from: () => ({
      update: (row: unknown) => ({
        eq: () => ({
          eq: async () => {
            updates.push(row);
            return { error: null };
          },
        }),
      }),
    }),
  } as unknown as SupabaseClient;
  return { db, updates, downloads };
}

afterEach(() => vi.unstubAllEnvs());

describe('sttConfig', () => {
  it('needs both the URL and the key, over HTTPS', () => {
    expect(sttConfig({})).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'https://x/stt' })).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'http://x/stt', AGLABS_STT_KEY: 'k' })).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'http://127.0.0.1.example.com/stt', AGLABS_STT_KEY: 'k' })).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'https://x/stt?query=yes', AGLABS_STT_KEY: 'k' })).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'https://x/stt#fragment', AGLABS_STT_KEY: 'k' })).toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'http://127.0.0.1:8888/stt', AGLABS_STT_KEY: 'k' })).not.toBeNull();
    expect(sttConfig({ AGLABS_STT_URL: 'https://x/stt/', AGLABS_STT_KEY: ' k ' })).toEqual({ url: 'https://x/stt', key: 'k' });
  });
});

describe('transcribeAudio', () => {
  it('posts the bytes with the key and returns the text', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: ' olá ' }), { status: 200 }));
    const text = await transcribeAudio(new Uint8Array([1, 2]), 'audio/ogg; codecs=opus', { url: 'https://s/stt', key: 'k' }, fetchImpl as unknown as typeof fetch);
    expect(text).toBe('olá');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://s/stt/v1/transcribe');
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('audio/ogg');
  });

  it('returns null when the service fails', async () => {
    const fetchImpl = vi.fn(async () => new Response('busy', { status: 503 }));
    expect(await transcribeAudio(new Uint8Array([1]), null, { url: 'https://s', key: 'k' }, fetchImpl as unknown as typeof fetch)).toBeNull();
    const throwing = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect(await transcribeAudio(new Uint8Array([1]), null, { url: 'https://s', key: 'k' }, throwing as unknown as typeof fetch)).toBeNull();
  });
});

describe('transcribeInboundAudio', () => {
  const ENV = () => {
    vi.stubEnv('AGLABS_STT_URL', 'https://s/stt');
    vi.stubEnv('AGLABS_STT_KEY', 'k');
  };
  const args = (over: Partial<{ accountId: string; mediaUrl: string; mediaType: string | null }> = {}) => ({
    accountId: ACCOUNT,
    conversationId: 'c1',
    messageRowId: 'm1',
    mediaUrl: MEDIA,
    mediaType: 'audio/ogg' as string | null,
    ...over,
  });

  it('does nothing without configuration', async () => {
    const { db, updates, downloads } = fakeDb();
    const fetchImpl = vi.fn();
    expect(await transcribeInboundAudio(db, args(), fetchImpl as unknown as typeof fetch)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(downloads).toEqual([]);
    expect(updates).toEqual([]);
  });

  it('never reads media outside the company chat-media folder', async () => {
    ENV();
    const { db, downloads } = fakeDb();
    const fetchImpl = vi.fn();
    for (const mediaUrl of [
      'https://evil.example/a.ogg',
      `/api/media/chat-media/account-${OTHER}/inbound/voice.ogg`,
      `/api/media/flow-media/account-${ACCOUNT}/voice.ogg`,
      `/api/media/chat-media/account-${ACCOUNT}/../x.ogg`,
    ]) {
      expect(await transcribeInboundAudio(db, args({ mediaUrl }), fetchImpl as unknown as typeof fetch)).toBeNull();
    }
    expect(downloads).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('skips empty or oversized audio', async () => {
    ENV();
    const fetchImpl = vi.fn();
    for (const blob of [new Blob([]), new Blob([new Uint8Array(STT_MAX_BYTES + 1)])]) {
      const { db, updates } = fakeDb(blob);
      expect(await transcribeInboundAudio(db, args(), fetchImpl as unknown as typeof fetch)).toBeNull();
      expect(updates).toEqual([]);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reads the private object, transcribes it and saves the text', async () => {
    ENV();
    const { db, updates, downloads } = fakeDb(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/ogg; codecs=opus' }));
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: 'quero marcar' })));
    const text = await transcribeInboundAudio(db, args({ mediaType: null }), fetchImpl as unknown as typeof fetch);
    expect(text).toBe('quero marcar');
    expect(downloads).toEqual([['chat-media', `account-${ACCOUNT}/inbound/voice.ogg`]]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'Content-Type': 'audio/ogg' });
    expect(updates).toEqual([{ transcript: 'quero marcar' }]);
  });

  it('accepts legacy public URLs of the same company', async () => {
    ENV();
    const { db, downloads } = fakeDb();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: 'oi' })));
    const legacy = `https://abc.supabase.co/storage/v1/object/public/chat-media/account-${ACCOUNT}/inbound/voice.ogg`;
    expect(await transcribeInboundAudio(db, args({ mediaUrl: legacy }), fetchImpl as unknown as typeof fetch)).toBe('oi');
    expect(downloads).toHaveLength(1);
  });
});

describe('voiceMessageText', () => {
  it('marks the text as a transcribed voice message', () => {
    expect(voiceMessageText('oi')).toBe('[Áudio transcrito] oi');
  });
});
