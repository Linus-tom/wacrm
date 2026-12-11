// AG LABS: a conversation handed to the team does not stay without the
// managed agent forever. Server only. Migration 9035 records when the AI was
// paused on a conversation (aglabs_ai_paused_at).
//   - Auto-resume: when the customer writes and nobody from the team sent a
//     message there for `autoResumeMinutes` since the pause, the agent takes
//     the conversation back (same as "Retomar IA": pause, assignee, reply
//     count and handoff note cleared).
//   - Reminder: a handoff the team has not answered after
//     `handoffReminderMinutes` notifies the same people again, once.
import type { SupabaseClient } from '@supabase/supabase-js';
import { handoffRecipients } from './handoff';
import { minutesLabel } from './labels';

/** Did a person from the team write on this conversation since `sinceIso`? */
async function teamWroteSince(db: SupabaseClient, conversationId: string, sinceIso: string) {
  const { data, error } = await db
    .from('messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'agent')
    .gte('created_at', sinceIso)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Called by the auto-reply when the conversation is paused for the AI.
 * Returns true when it handed the conversation back to the agent.
 */
export async function autoResumeIfIdle(
  db: SupabaseClient,
  args: { accountId: string; conversationId: string; autoResumeMinutes: number },
  now = Date.now()
): Promise<boolean> {
  if (!args.autoResumeMinutes) return false;
  const { data: conv, error } = await db
    .from('conversations')
    .select('ai_autoreply_disabled, aglabs_ai_paused_at')
    .eq('id', args.conversationId)
    .eq('account_id', args.accountId)
    .maybeSingle();
  if (error || !conv?.ai_autoreply_disabled || !conv.aglabs_ai_paused_at) return false;
  const cutoff = now - args.autoResumeMinutes * 60_000;
  if (Date.parse(conv.aglabs_ai_paused_at as string) > cutoff) return false;
  if (await teamWroteSince(db, args.conversationId, new Date(cutoff).toISOString())) return false;
  // Conditional on the same pause, so a "Retomar"/"Assumir" click in between wins.
  const { data: updated, error: upErr } = await db
    .from('conversations')
    .update({ ai_autoreply_disabled: false, assigned_agent_id: null, ai_reply_count: 0, ai_handoff_summary: null })
    .eq('id', args.conversationId)
    .eq('account_id', args.accountId)
    .eq('ai_autoreply_disabled', true)
    .eq('aglabs_ai_paused_at', conv.aglabs_ai_paused_at as string)
    .select('id')
    .maybeSingle();
  if (upErr) throw upErr;
  return !!updated;
}

type PausedRow = {
  id: string;
  account_id: string;
  contact_id: string;
  assigned_agent_id: string | null;
  aglabs_ai_paused_at: string;
  last_message_at: string | null;
  contact: { name: string | null; phone: string | null } | null;
};

const REMINDER_BATCH = 50;
/** Older pauses are not news any more: no reminder. */
const REMINDER_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Cron: remind the team of handoffs nobody answered. One reminder per pause.
 * Returns how many conversations were reminded.
 */
export async function remindUnansweredHandoffs(db: SupabaseClient, now = Date.now()): Promise<number> {
  const { data: attendants, error } = await db
    .from('aglabs_attendants')
    .select('account_id,name,handoff_user_id,handoff_reminder_minutes')
    .eq('enabled', true)
    .gt('handoff_reminder_minutes', 0);
  if (error) throw error;
  let reminded = 0;
  for (const a of attendants ?? []) {
    const minutes = a.handoff_reminder_minutes as number;
    const { data: rows, error: convErr } = await db
      .from('conversations')
      .select('id,account_id,contact_id,assigned_agent_id,aglabs_ai_paused_at,last_message_at,contact:contacts(name,phone)')
      .eq('account_id', a.account_id)
      .eq('ai_autoreply_disabled', true)
      .is('aglabs_handoff_reminded_at', null)
      .neq('status', 'closed')
      .lte('aglabs_ai_paused_at', new Date(now - minutes * 60_000).toISOString())
      .gte('aglabs_ai_paused_at', new Date(now - REMINDER_MAX_AGE_MS).toISOString())
      .limit(REMINDER_BATCH);
    if (convErr) throw convErr;
    for (const conv of (rows ?? []) as unknown as PausedRow[]) {
      // Claim first: two cron ticks never remind twice.
      const { data: claimed, error: claimErr } = await db
        .from('conversations')
        .update({ aglabs_handoff_reminded_at: new Date(now).toISOString() })
        .eq('id', conv.id)
        .is('aglabs_handoff_reminded_at', null)
        .eq('aglabs_ai_paused_at', conv.aglabs_ai_paused_at)
        .select('id')
        .maybeSingle();
      if (claimErr) throw claimErr;
      if (!claimed) continue;
      if (await teamWroteSince(db, conv.id, conv.aglabs_ai_paused_at)) continue;
      const recipients = conv.assigned_agent_id
        ? [conv.assigned_agent_id]
        : await handoffRecipients(db, conv.account_id, (a.handoff_user_id as string | null) ?? null);
      if (!recipients.length) continue;
      const who = conv.contact?.name || conv.contact?.phone || 'um cliente';
      const { error: nErr } = await db.from('notifications').insert(
        recipients.map((userId) => ({
          account_id: conv.account_id,
          user_id: userId,
          type: 'ai_handoff',
          conversation_id: conv.id,
          contact_id: conv.contact_id,
          actor_user_id: null,
          title: 'Cliente aguardando a equipe',
          body: `${who} está sem resposta há ${minutesLabel(minutes)} depois que ${a.name as string} passou a conversa para a equipe.`,
        }))
      );
      if (nErr) throw nErr;
      reminded += 1;
    }
  }
  return reminded;
}
