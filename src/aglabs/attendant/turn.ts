// Pieces of an auto-reply turn when the company uses a managed agent
// (called from src/lib/ai/auto-reply.ts).
import type { SupabaseClient } from '@supabase/supabase-js';
import { parsePolicy } from '@/aglabs/agenda/policy';
import { buildHandoffSummary } from '@/lib/ai/handoff';
import type { ChatMessage } from '@/lib/ai/types';
import type { Attendant } from './config';
import { conversationRef } from './ref';
import { DEFAULT_TIME_ZONE, buildAttendantContext } from './prompt';
import { handoffRecipients, notifyHandoff } from './handoff';

/** Company time zone: the first active professional's, else Brazil. */
export async function companyTimeZone(db: SupabaseClient, accountId: string) {
  const { data } = await db
    .from('aglabs_agenda_professionals')
    .select('scheduling_policy')
    .eq('account_id', accountId)
    .eq('active', true)
    .order('display_name')
    .limit(1)
    .maybeSingle();
  return parsePolicy(data?.scheduling_policy)?.timeZone ?? DEFAULT_TIME_ZONE;
}

async function contactOf(db: SupabaseClient, accountId: string, contactId: string) {
  const { data } = await db
    .from('contacts')
    .select('name,phone')
    .eq('account_id', accountId)
    .eq('id', contactId)
    .maybeSingle();
  return { name: (data?.name as string | null) ?? null, phone: (data?.phone as string | null) ?? null };
}

export async function attendantSystemPrompt(
  db: SupabaseClient,
  attendant: Attendant,
  conversationId: string,
  contactId: string,
  now = new Date()
) {
  const [timeZone, contact] = await Promise.all([
    companyTimeZone(db, attendant.accountId),
    contactOf(db, attendant.accountId, contactId),
  ]);
  return buildAttendantContext({
    now,
    timeZone,
    contactName: contact.name,
    contactPhone: contact.phone,
    ref: conversationRef(attendant.accountId, conversationId),
    modules: attendant.modules,
  });
}

/** Stop the agent on this conversation and tell the team. Never throws. */
export async function finishAttendantHandoff(
  db: SupabaseClient,
  attendant: Attendant,
  args: { conversationId: string; contactId: string; messages: ChatMessage[]; replyCount: number }
) {
  try {
    const summary = buildHandoffSummary({ messages: args.messages, replyCount: args.replyCount });
    const { error } = await db
      .from('conversations')
      .update({ ai_autoreply_disabled: true, ai_handoff_summary: summary })
      .eq('id', args.conversationId)
      .eq('account_id', attendant.accountId);
    if (error) throw error;
    const contact = await contactOf(db, attendant.accountId, args.contactId);
    const lastCustomer = [...args.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    await notifyHandoff(db, {
      accountId: attendant.accountId,
      conversationId: args.conversationId,
      contactId: args.contactId,
      agentName: attendant.name,
      contactLabel: contact.name || contact.phone || 'um cliente',
      lastMessage: lastCustomer,
      recipients: await handoffRecipients(db, attendant.accountId, attendant.handoffUserId),
    });
  } catch (err) {
    console.error('[aglabs attendant] handoff failed:', err);
  }
}
