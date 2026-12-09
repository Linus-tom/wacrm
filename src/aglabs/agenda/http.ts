// Shared helpers for the Agenda API routes (server only).
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function json(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export function agendaEnabled() {
  return process.env.TOMCRM_AGENDA_ENABLED === '1';
}

export function hidden() {
  return json({ error: 'Agenda não habilitada.' }, 404);
}

/** The professional must be active in the caller's company. */
export async function activeProfessional(accountId: string, id: string | null) {
  if (!id || !uuid.test(id)) return null;
  const { data, error } = await supabaseAdmin()
    .from('aglabs_agenda_professionals')
    .select('id,display_name,scheduling_policy')
    .eq('account_id', accountId)
    .eq('id', id)
    .eq('active', true)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function boundedJson(req: Request, max = 8192) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') ?? ''))
    throw new Error('Unsupported content type');
  if (!req.body) throw new Error('Missing body');
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let raw = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new Error('Body too large');
      }
      raw += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}
