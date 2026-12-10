// AG LABS: transcription of inbound voice messages (issue #106).
//
// One speech-to-text service for every company: AG LABS' own Whisper on
// VPS3 (infra in the manual), reached at AGLABS_STT_URL with the bearer key
// AGLABS_STT_KEY. The CRM sends the audio bytes, never a URL, so the service
// fetches nothing. Strictly best-effort: without the env vars, or when the
// service fails or is slow, the audio stays available without a transcript. Server only.
import type { SupabaseClient } from '@supabase/supabase-js';

/** Same byte cap as shared-stt; duration and codecs are checked there. */
export const STT_MAX_BYTES = 8 * 1024 * 1024;
const STT_TIMEOUT_MS = 45_000;
const MEDIA_TIMEOUT_MS = 15_000;
const MAX_TRANSCRIPT_CHARS = 8_000;

interface SttConfig {
  url: string;
  key: string;
}

export function sttConfig(env: Record<string, string | undefined> = process.env): SttConfig | null {
  const url = env.AGLABS_STT_URL?.trim();
  const key = env.AGLABS_STT_KEY?.trim();
  if (!url || !key) return null;
  try {
    const endpoint = new URL(url);
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
    if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && endpoint.hostname === '127.0.0.1')) return null;
  } catch {
    return null;
  }
  return { url: url.replace(/\/+$/, ''), key };
}

/** Only our own storage: the mirrored copy of the customer's audio. */
export function isOwnStorageUrl(mediaUrl: string, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): boolean {
  if (!supabaseUrl) return false;
  try {
    const media = new URL(mediaUrl);
    const own = new URL(supabaseUrl);
    return media.origin === own.origin && media.pathname.startsWith('/storage/v1/object/');
  } catch {
    return false;
  }
}

async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (!res.body) return null;
  if (declared > max) {
    void res.body.cancel().catch(() => {});
    return null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!total) return null;
  const audio = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    audio.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return audio;
}

/** Audio bytes → text, or null on any failure. */
export async function transcribeAudio(
  audio: Uint8Array,
  mimeType: string | null,
  config: SttConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (audio.byteLength === 0 || audio.byteLength > STT_MAX_BYTES) return null;
  try {
    const res = await fetchImpl(`${config.url}/v1/transcribe`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': mimeType?.split(';')[0].trim().toLowerCase() || 'application/octet-stream',
      },
      body: audio as unknown as BodyInit,
      signal: AbortSignal.timeout(STT_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[aglabs stt] transcription failed: HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
    const text = typeof data?.text === 'string' ? data.text.trim() : '';
    return text ? text.slice(0, MAX_TRANSCRIPT_CHARS) : null;
  } catch (err) {
    console.warn('[aglabs stt] transcription failed:', err instanceof Error ? err.name : 'error');
    return null;
  }
}

/**
 * Transcribes an inbound audio message and saves the text on its row.
 * Returns the transcript, or null when there is none (not configured,
 * media not in our storage, or the service failed).
 */
export async function transcribeInboundAudio(
  db: SupabaseClient,
  args: { messageRowId: string; mediaUrl: string | null | undefined; mediaType: string | null | undefined },
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const config = sttConfig();
  if (!config || !args.mediaUrl || !isOwnStorageUrl(args.mediaUrl)) return null;
  let audio: Uint8Array | null = null;
  let mimeType = args.mediaType;
  try {
    const res = await fetchImpl(args.mediaUrl, {
      redirect: 'error',
      signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
    });
    if (res.ok) {
      audio = await readCapped(res, STT_MAX_BYTES);
      if (!mimeType || mimeType === 'application/octet-stream') mimeType = res.headers.get('content-type') ?? mimeType;
    }
  } catch {
    audio = null;
  }
  if (!audio) return null;
  const text = await transcribeAudio(audio, mimeType ?? null, config, fetchImpl);
  if (!text) return null;
  const { error } = await db.from('messages').update({ transcript: text }).eq('id', args.messageRowId);
  if (error) console.warn('[aglabs stt] could not save the transcript:', error.message);
  return text;
}

/** How a transcribed voice message reads to the AI. */
export function voiceMessageText(transcript: string): string {
  return `[Áudio transcrito] ${transcript}`;
}
