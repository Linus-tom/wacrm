// Start Google sign-in for one professional (admins only).
import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { activeProfessional, agendaEnabled, hidden, json } from '@/aglabs/agenda/http';
import { authorizationUrl } from '@/aglabs/agenda/google/api';
import { googleConfigured } from '@/aglabs/agenda/google/config';
import { NONCE_COOKIE, STATE_TTL_MS, newNonce, signState } from '@/aglabs/agenda/google/state';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!agendaEnabled()) return hidden();
  try {
    const { accountId, userId } = await requireRole('admin');
    if (!googleConfigured()) return json({ error: 'Google Agenda não configurado.' }, 503);
    const professional = await activeProfessional(
      accountId,
      new URL(req.url).searchParams.get('professional')
    );
    if (!professional) return hidden();
    const nonce = newNonce();
    const state = signState({
      accountId,
      userId,
      professionalId: professional.id,
      expiresAt: Date.now() + STATE_TTL_MS,
      nonce,
    });
    const response = NextResponse.redirect(authorizationUrl(state), 303);
    response.headers.set('Cache-Control', 'private, no-store');
    response.cookies.set(NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: new URL(req.url).protocol === 'https:',
      sameSite: 'lax',
      path: '/api/aglabs/agenda/google',
      maxAge: STATE_TTL_MS / 1000,
    });
    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}
