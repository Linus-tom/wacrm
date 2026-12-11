import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage } from './types'
import { aiContextMessageLimit } from './defaults'
import { voiceMessageText } from '@/aglabs/transcribe/stt'

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot'
  content_type?: string
  content_text: string | null
  transcript?: string | null
}

/** AG LABS: a transcribed voice message reads as text (issue #106). */
function messageText(m: DbMessage): string {
  if (m.content_type === 'audio') return m.transcript?.trim() ? voiceMessageText(m.transcript.trim()) : ''
  return m.content_text?.trim() ?? ''
}

/**
 * Fetch the last N text messages of a conversation and map them to the
 * provider-neutral chat shape. Customer messages become `user`; agent
 * and bot messages become `assistant`. Non-text messages (media,
 * templates, interactive) are excluded — they carry no text to model —
 * except AG LABS' transcribed voice messages.
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit: number = aiContextMessageLimit(),
): Promise<ChatMessage[]> {
  const { data, error } = await db
    .from('messages')
    .select('sender_type, content_type, content_text, transcript')
    .eq('conversation_id', conversationId)
    .in('content_type', ['text', 'audio'])
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const rows = ((data ?? []) as DbMessage[]).reverse()
  return rows
    .map((m) => ({ m, text: messageText(m) }))
    .filter(({ text }) => text)
    .map(({ m, text }) => ({
      role: m.sender_type === 'customer' ? 'user' : 'assistant',
      content: text,
    }))
}
