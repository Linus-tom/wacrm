// AG LABS: "digitando…" for the customer while a person types in the inbox
// (src/aglabs/inbox/typing.ts). Evolution shows it for a few seconds per
// ping; Meta needs the customer's last message id and also marks it read.
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { loadAccountMetaCredentials } from '@/lib/flows/meta-send';
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api';
import { evolutionSendComposing } from '@/lib/whatsapp/evolution/send';
import { isEvolutionPhoneNumberId } from '@/lib/whatsapp/evolution/provider';
import { boundedJson, json } from '@/aglabs/agenda/http';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A bit longer than the browser's ping interval, so it does not flicker. */
const COMPOSING_MS = 10_000;

export async function POST(req: Request) {
  try {
    const { accountId, userId } = await requireRole('agent');
    const limit = checkRateLimit(`aglabs-typing:${userId}`, { limit: 30, windowMs: 60_000 });
    if (!limit.success) return rateLimitResponse(limit);
    let body: { conversationId?: unknown };
    try {
      body = (await boundedJson(req, 512)) as typeof body;
    } catch {
      return json({ error: 'Pedido inválido.' }, 400);
    }
    const conversationId = typeof body?.conversationId === 'string' ? body.conversationId : '';
    if (!UUID.test(conversationId)) return json({ error: 'Pedido inválido.' }, 400);

    const db = supabaseAdmin();
    const { data: conv } = await db
      .from('conversations')
      .select('id, contact:contacts(phone)')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle();
    const phone = (conv as { contact?: { phone?: string | null } | null } | null)?.contact?.phone;
    if (!conv || !phone) return json({ ok: false }, 404);

    try {
      const creds = await loadAccountMetaCredentials(db, accountId);
      if (isEvolutionPhoneNumberId(creds.phoneNumberId)) {
        await evolutionSendComposing({ ...creds, to: phone, delayMs: COMPOSING_MS });
      } else {
        const { data: last } = await db
          .from('messages')
          .select('message_id, created_at')
          .eq('conversation_id', conversationId)
          .eq('sender_type', 'customer')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        // Meta only takes it inside the 24h service window.
        const fresh = last?.created_at && Date.now() - Date.parse(last.created_at as string) < 24 * 3_600_000;
        if (last?.message_id && fresh) await sendTypingIndicator({ ...creds, messageId: last.message_id as string });
      }
    } catch {
      // Cosmetic: never an error for the person typing.
    }
    return json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
