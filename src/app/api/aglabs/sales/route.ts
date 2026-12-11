// AG LABS: the commercial briefing (#47). Read-only facts for the Início
// and the assistant screen; any member of the account may read them.
import { NextResponse } from 'next/server'
import { ForbiddenError, UnauthorizedError, requireRole, toErrorResponse } from '@/lib/auth/account'
import { loadInsights } from '@/aglabs/sales/load'
import { agendaLeftToday } from '@/aglabs/agenda/tom'

export async function GET() {
  try {
    const account = await requireRole('viewer')
    const [insights, agendaToday] = await Promise.all([
      loadInsights(account.supabase, account.accountId),
      // AG LABS: with the Agenda, Tom's line also says what is left today.
      agendaLeftToday(account).catch(() => null),
    ])
    if (agendaToday !== null) insights.agendaToday = agendaToday
    return NextResponse.json(insights, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) return toErrorResponse(err)
    console.error('[aglabs/sales] failed', err)
    return NextResponse.json({ error: 'insights_failed' }, { status: 500 })
  }
}
