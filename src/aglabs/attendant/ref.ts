// Conversation reference handed to the managed agent with each turn. The
// agent passes it back to the CRM tools, which act only on that
// conversation's contact: a prompt-injected agent cannot reach another
// customer's bookings, even within the same company.
import { createHmac, timingSafeEqual } from 'node:crypto';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function secret(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) throw new Error('ENCRYPTION_KEY is not configured');
  // Derived key: the encryption key itself is never used as an HMAC key.
  return createHmac('sha256', Buffer.from(key, 'hex')).update('aglabs:attendant-ref:v1').digest();
}

function signature(accountId: string, conversationId: string) {
  return createHmac('sha256', secret())
    .update(`${accountId}:${conversationId.toLowerCase()}`)
    .digest('base64url')
    .slice(0, 22);
}

export function conversationRef(accountId: string, conversationId: string): string {
  return `c.${conversationId.toLowerCase()}.${signature(accountId, conversationId)}`;
}

/** The conversation id when the reference was issued for this company. */
export function verifyConversationRef(accountId: string, ref: unknown): string | null {
  if (typeof ref !== 'string' || ref.length > 80) return null;
  const match = /^c\.([\da-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(ref.trim());
  if (!match || !UUID.test(match[1])) return null;
  const expected = Buffer.from(signature(accountId, match[1]));
  const given = Buffer.from(match[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) ? match[1] : null;
}
