// Reference handed to the managed agent with each turn. The agent passes it
// back to the CRM tools, which act only on that customer: a prompt-injected
// agent cannot reach another customer's bookings, even within the same
// company. 'c.' names a WhatsApp conversation; 'k.' a contact, used by the
// dashboard's "test as a customer" chat, which has no conversation.
import { createHmac, timingSafeEqual } from 'node:crypto';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function secret(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) throw new Error('ENCRYPTION_KEY is not configured');
  // Derived key: the encryption key itself is never used as an HMAC key.
  return createHmac('sha256', Buffer.from(key, 'hex')).update('aglabs:attendant-ref:v1').digest();
}

type Kind = 'c' | 'k';

function signature(accountId: string, kind: Kind, id: string) {
  // Conversation refs keep the original message so issued refs stay valid.
  const message = kind === 'c' ? `${accountId}:${id}` : `${accountId}:contact:${id}`;
  return createHmac('sha256', secret()).update(message).digest('base64url').slice(0, 22);
}

export function conversationRef(accountId: string, conversationId: string): string {
  const id = conversationId.toLowerCase();
  return `c.${id}.${signature(accountId, 'c', id)}`;
}

export function contactRef(accountId: string, contactId: string): string {
  const id = contactId.toLowerCase();
  return `k.${id}.${signature(accountId, 'k', id)}`;
}

export type CustomerRef = { conversationId: string } | { contactId: string };

/** What the reference points at, when it was issued for this company. */
export function verifyRef(accountId: string, ref: unknown): CustomerRef | null {
  if (typeof ref !== 'string' || ref.length > 80) return null;
  const match = /^([ck])\.([\da-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(ref.trim());
  if (!match || !UUID.test(match[2])) return null;
  const kind = match[1] as Kind;
  const expected = Buffer.from(signature(accountId, kind, match[2]));
  const given = Buffer.from(match[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return kind === 'c' ? { conversationId: match[2] } : { contactId: match[2] };
}

/** The conversation id when the reference names a conversation of this company. */
export function verifyConversationRef(accountId: string, ref: unknown): string | null {
  const found = verifyRef(accountId, ref);
  return found && 'conversationId' in found ? found.conversationId : null;
}
