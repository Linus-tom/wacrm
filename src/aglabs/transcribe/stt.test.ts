import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isOwnStorageUrl, STT_MAX_BYTES, sttConfig, transcribeAudio, transcribeInboundAudio, voiceMessageText } from './stt';

const SUPA = 'https://abc.supabase.co';
const MEDIA = `${SUPA}/storage/v1/object/public/chat-media/acc/voice.ogg`;

function fakeDb() {
  const updates: unknown[] = [];
  const db = {
    from: () => ({
      update: (row: unknown) => ({
        eq: async () => {
          updates.push(row);
          return { error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient;
  return { db, updates };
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

describe('isOwnStorageUrl', () => {
  it('accepts only our Supabase storage', () => {
    expect(isOwnStorageUrl(MEDIA, SUPA)).toBe(true);
    expect(isOwnStorageUrl('https://evil.example/storage/v1/object/x', SUPA)).toBe(false);
    expect(isOwnStorageUrl(`${SUPA}/rest/v1/messages`, SUPA)).toBe(false);
    expect(isOwnStorageUrl('not a url', SUPA)).toBe(false);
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
  it('does nothing without configuration', async () => {
    const { db, updates } = fakeDb();
    const fetchImpl = vi.fn();
    expect(await transcribeInboundAudio(db, { messageRowId: 'm1', mediaUrl: MEDIA, mediaType: 'audio/ogg' }, fetchImpl as unknown as typeof fetch)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(updates).toEqual([]);
  });

  it('never fetches media outside our storage', async () => {
    vi.stubEnv('AGLABS_STT_URL', 'https://s/stt');
    vi.stubEnv('AGLABS_STT_KEY', 'k');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPA);
    const { db } = fakeDb();
    const fetchImpl = vi.fn();
    expect(await transcribeInboundAudio(db, { messageRowId: 'm1', mediaUrl: 'https://evil.example/a.ogg', mediaType: null }, fetchImpl as unknown as typeof fetch)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('stops an oversized media stream even if it has no Content-Length', async () => {
    vi.stubEnv('AGLABS_STT_URL', 'https://s/stt');
    vi.stubEnv('AGLABS_STT_KEY', 'k');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPA);
    const { db, updates } = fakeDb();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(STT_MAX_BYTES + 1)); },
      cancel,
    });
    const fetchImpl = vi.fn(async () => new Response(stream));
    const text = await transcribeInboundAudio(db, { messageRowId: 'm1', mediaUrl: MEDIA, mediaType: 'audio/ogg' }, fetchImpl as unknown as typeof fetch);
    expect(text).toBeNull();
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(MEDIA, expect.objectContaining({ redirect: 'error' }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(updates).toEqual([]);
  });

  it('downloads the audio, transcribes it and saves the text', async () => {
    vi.stubEnv('AGLABS_STT_URL', 'https://s/stt');
    vi.stubEnv('AGLABS_STT_KEY', 'k');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPA);
    const { db, updates } = fakeDb();
    const fetchImpl = vi.fn(async (url: string, _options: RequestInit) =>
      url === MEDIA
        ? new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'audio/ogg; codecs=opus' } })
        : new Response(JSON.stringify({ text: 'quero marcar' })),
    );
    const text = await transcribeInboundAudio(db, { messageRowId: 'm1', mediaUrl: MEDIA, mediaType: null }, fetchImpl as unknown as typeof fetch);
    expect(text).toBe('quero marcar');
    expect(fetchImpl.mock.calls[1][1].headers).toMatchObject({ 'Content-Type': 'audio/ogg' });
    expect(updates).toEqual([{ transcript: 'quero marcar' }]);
  });
});

describe('voiceMessageText', () => {
  it('marks the text as a transcribed voice message', () => {
    expect(voiceMessageText('oi')).toBe('[Áudio transcrito] oi');
  });
});
