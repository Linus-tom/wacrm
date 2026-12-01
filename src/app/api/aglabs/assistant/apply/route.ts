// AG LABS: applies one card the assistant proposed (#38), exactly once.
// The card's id is claimed in aglabs_assistant_actions before anything
// is created, so repeats return the first result. Creation itself goes
// through the app's own routes, with their validation and permissions.
// Message templates are never applied here: they open the editor.
import { NextResponse } from 'next/server'
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { POST as createQuickReply } from '@/app/api/quick-replies/route'
import { POST as createAutomation } from '@/app/api/automations/route'
import {
  automationRequest,
  parseAction,
  quickReplyRequest,
} from '@/aglabs/assistant/protocol'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const headers = { 'Cache-Control': 'no-store' }

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
    const body = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown } | null
    const id = typeof body?.id === 'string' && UUID.test(body.id) ? body.id : null
    const action = parseAction(body?.action)
    if (!id || !action || (action.kind !== 'quick_reply' && action.kind !== 'automation')) {
      return NextResponse.json({ error: 'invalid_action' }, { status: 400, headers })
    }

    const db = supabaseAdmin()
    const { data: claimed, error: claimError } = await db
      .from('aglabs_assistant_actions')
      .upsert(
        { id, account_id: accountId, user_id: userId, kind: action.kind },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      .select('id')
    if (claimError) throw claimError

    if (!claimed?.length) {
      // Already claimed: by this card before, or another account guessing ids.
      const { data: prior } = await db
        .from('aglabs_assistant_actions')
        .select('account_id, status, href')
        .eq('id', id)
        .maybeSingle()
      if (!prior || prior.account_id !== accountId) {
        return NextResponse.json({ error: 'invalid_action' }, { status: 400, headers })
      }
      if (prior.status === 'done') {
        return NextResponse.json({ href: prior.href, repeated: true }, { headers })
      }
      return NextResponse.json({ error: 'in_progress' }, { status: 409, headers })
    }

    const forward = new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        action.kind === 'quick_reply' ? quickReplyRequest(action) : automationRequest(action),
      ),
    })
    const res = action.kind === 'quick_reply' ? await createQuickReply(forward) : await createAutomation(forward)
    const data = (await res.json().catch(() => ({}))) as { error?: unknown; automation?: { id?: string } }

    if (!res.ok) {
      // Nothing was created: release the id so the card can be tried again.
      await db.from('aglabs_assistant_actions').delete().eq('id', id)
      const message = typeof data.error === 'string' ? data.error : 'apply_failed'
      return NextResponse.json({ error: message }, { status: res.status, headers })
    }

    const href =
      action.kind === 'quick_reply'
        ? '/settings?tab=quick-replies'
        : data.automation?.id
          ? `/automations/${data.automation.id}/edit`
          : '/automations'
    await db
      .from('aglabs_assistant_actions')
      .update({ status: 'done', href, updated_at: new Date().toISOString() })
      .eq('id', id)
    return NextResponse.json({ href }, { headers })
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return toErrorResponse(err)
    }
    console.error('[aglabs/assistant/apply] failed', err)
    return NextResponse.json({ error: 'apply_failed' }, { status: 500, headers })
  }
}
