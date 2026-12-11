// AG LABS: WhatsApp by QR code (Evolution API) for the caller's account.
//   GET    state, plus the QR code while pairing
//   POST   create the account's instance (or resume pairing)
//   PUT    reopen the current session, no new QR code
//   PATCH  unlink the current session and pair again
//   DELETE unlink the phone and remove the instance
// Owner and admin only, like the Meta connection.
//
// whatsapp_config is written only by the service role (upstream migration
// 067: identity columns are server-only), so after requireRole('admin') has
// resolved the caller's account, every read and write here goes through the
// service-role client, always scoped by that accountId.
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { evolutionClientFromEnv } from '@/lib/whatsapp/evolution/client';
import {
  EvolutionConnectionError,
  disconnectEvolution,
  getEvolutionConnection,
  reconnectEvolution,
  restartEvolution,
  startEvolutionConnection,
} from '@/lib/whatsapp/evolution/connection';

const NO_STORE = { 'Cache-Control': 'no-store' };

function webhookBase(request: Request): string {
  const configured = process.env.EVOLUTION_WEBHOOK_BASE_URL?.trim();
  return (configured || new URL(request.url).origin).replace(/\/+$/, '');
}

function failure(err: unknown) {
  if (err instanceof EvolutionConnectionError) {
    const status = err.code === 'not_configured' ? 503 : 409;
    return NextResponse.json(
      { error: err.code },
      { status, headers: NO_STORE }
    );
  }
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return toErrorResponse(err);
  }
  console.error(
    '[evolution/connection]',
    err instanceof Error ? err.message : err
  );
  return NextResponse.json(
    { error: 'evolution_unavailable' },
    { status: 502, headers: NO_STORE }
  );
}

export async function GET() {
  try {
    const { accountId } = await requireRole('admin');
    const view = await getEvolutionConnection({
      db: supabaseAdmin(),
      client: evolutionClientFromEnv(),
      accountId,
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin');
    const base = webhookBase(request);
    const view = await startEvolutionConnection({
      db: supabaseAdmin(),
      client: evolutionClientFromEnv(),
      accountId,
      userId,
      webhookUrlFor: (instance) => `${base}/api/evolution/webhook/${instance}`,
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    return failure(err);
  }
}

export async function PUT() {
  try {
    const { accountId } = await requireRole('admin');
    const view = await restartEvolution({
      db: supabaseAdmin(),
      client: evolutionClientFromEnv(),
      accountId,
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    return failure(err);
  }
}

export async function PATCH() {
  try {
    const { accountId } = await requireRole('admin');
    const view = await reconnectEvolution({
      db: supabaseAdmin(),
      client: evolutionClientFromEnv(),
      accountId,
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    return failure(err);
  }
}

export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin');
    await disconnectEvolution({
      db: supabaseAdmin(),
      client: evolutionClientFromEnv(),
      accountId,
    });
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (err) {
    return failure(err);
  }
}
