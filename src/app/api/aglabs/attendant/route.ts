// AG LABS: the company's managed agent as the dashboard sees it. Members
// read a summary (no endpoint, no key); owners and admins pause or resume
// it and choose when it takes a forgotten handoff back and when the team is
// reminded. Everything else is configured by AG LABS.
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { boundedJson, json } from '@/aglabs/agenda/http';
import { loadAttendantSummary } from '@/aglabs/attendant/config';
import { isAutoResumeChoice, isReminderChoice } from '@/aglabs/attendant/labels';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { accountId } = await requireRole('viewer');
    return json({ attendant: await loadAttendantSummary(supabaseAdmin(), accountId) });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const { accountId } = await requireRole('admin');
    let body: { paused?: unknown; autoResumeMinutes?: unknown; handoffReminderMinutes?: unknown };
    try {
      body = (await boundedJson(req, 1024)) as typeof body;
    } catch {
      return json({ error: 'Pedido inválido.' }, 400);
    }
    const update: Record<string, unknown> = {};
    if (body?.paused !== undefined) {
      if (typeof body.paused !== 'boolean') return json({ error: 'Pedido inválido.' }, 400);
      update.paused = body.paused;
    }
    if (body?.autoResumeMinutes !== undefined) {
      if (!isAutoResumeChoice(body.autoResumeMinutes)) return json({ error: 'Tempo inválido.' }, 400);
      update.auto_resume_minutes = body.autoResumeMinutes;
    }
    if (body?.handoffReminderMinutes !== undefined) {
      if (!isReminderChoice(body.handoffReminderMinutes)) return json({ error: 'Tempo inválido.' }, 400);
      update.handoff_reminder_minutes = body.handoffReminderMinutes;
    }
    if (Object.keys(update).length === 0) return json({ error: 'Pedido inválido.' }, 400);
    const { data, error } = await supabaseAdmin()
      .from('aglabs_attendants')
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
      .select('account_id')
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: 'Atendente não encontrado.' }, 404);
    return json({ attendant: await loadAttendantSummary(supabaseAdmin(), accountId) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
