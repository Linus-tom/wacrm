// When the managed agent hands a conversation to the team: pause it on that
// conversation, keep a short note and notify the configured person (or the
// company's owners and admins). The conversation stays in the shared queue.
import type { SupabaseClient } from '@supabase/supabase-js';

export async function handoffRecipients(
  db: SupabaseClient,
  accountId: string,
  preferred: string | null
): Promise<string[]> {
  if (preferred) {
    const { data, error } = await db
      .from('profiles')
      .select('user_id')
      .eq('account_id', accountId)
      .eq('user_id', preferred)
      .maybeSingle();
    if (error) throw error;
    if (data) return [data.user_id as string];
  }
  const { data, error } = await db
    .from('profiles')
    .select('user_id')
    .eq('account_id', accountId)
    .in('account_role', ['owner', 'admin'])
    .limit(20);
  if (error) throw error;
  return (data ?? []).map((r) => r.user_id as string);
}

export async function notifyHandoff(
  db: SupabaseClient,
  args: {
    accountId: string;
    conversationId: string;
    contactId: string;
    agentName: string;
    contactLabel: string;
    lastMessage: string;
    recipients: string[];
  }
) {
  if (args.recipients.length === 0) return;
  const quote = args.lastMessage.replace(/\s+/g, ' ').trim();
  const body = `${args.agentName} passou a conversa com ${args.contactLabel} para a equipe.${
    quote ? ` Última mensagem: “${quote.length > 140 ? `${quote.slice(0, 139)}…` : quote}”` : ''
  }`;
  const { error } = await db.from('notifications').insert(
    args.recipients.map((userId) => ({
      account_id: args.accountId,
      user_id: userId,
      type: 'ai_handoff',
      conversation_id: args.conversationId,
      contact_id: args.contactId,
      actor_user_id: null,
      title: 'Atendimento passado para a equipe',
      body,
    }))
  );
  if (error) throw error;
}
