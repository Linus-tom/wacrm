// AG LABS: outbound messages for Evolution accounts. Each sender in
// meta-api.ts has a one-line guard that routes `evo:` phone number ids here,
// so the inbox, automations, flows, AI replies and broadcasts send through
// Evolution without changes. See docs/aglabs/adr/0001.
import {
  evolutionClientFromEnv,
  type EvolutionClient,
  type EvolutionMediaKind,
} from './client';
import { evolutionInstanceFromPhoneNumberId } from './provider';
import { interactiveAsText } from './template-text';

export { interactiveAsText };

export interface EvolutionSendResult {
  messageId: string;
}

interface Base {
  phoneNumberId: string;
  accessToken: string;
}

function target(
  phoneNumberId: string,
  client: EvolutionClient | null
): { instance: string; client: EvolutionClient } {
  const instance = evolutionInstanceFromPhoneNumberId(phoneNumberId);
  if (!instance) throw new Error('Invalid Evolution phone number id');
  if (!client) throw new Error('Evolution API is not configured');
  return { instance, client };
}

export async function evolutionSendText(
  args: Base & { to: string; text: string; contextMessageId?: string },
  client: EvolutionClient | null = evolutionClientFromEnv()
): Promise<EvolutionSendResult> {
  const t = target(args.phoneNumberId, client);
  const res = await t.client.sendText(t.instance, args.accessToken, {
    to: args.to,
    text: args.text,
    quotedMessageId: args.contextMessageId,
  });
  return { messageId: res.messageId };
}

export async function evolutionSendMedia(
  args: Base & {
    to: string;
    kind: EvolutionMediaKind;
    link: string;
    caption?: string;
    filename?: string;
    contextMessageId?: string;
  },
  client: EvolutionClient | null = evolutionClientFromEnv()
): Promise<EvolutionSendResult> {
  const t = target(args.phoneNumberId, client);
  const res = await t.client.sendMedia(t.instance, args.accessToken, {
    to: args.to,
    kind: args.kind,
    media: args.link,
    caption: args.kind === 'audio' ? undefined : args.caption,
    fileName: args.filename,
    quotedMessageId: args.contextMessageId,
  });
  return { messageId: res.messageId };
}

/**
 * Reactions from the inbox target the customer's messages, so the key is
 * built with `fromMe: false`.
 */
export async function evolutionSendReaction(
  args: Base & { to: string; targetMessageId: string; emoji: string },
  client: EvolutionClient | null = evolutionClientFromEnv()
): Promise<EvolutionSendResult> {
  const t = target(args.phoneNumberId, client);
  const digits = args.to.replace(/\D/g, '');
  const res = await t.client.sendReaction(t.instance, args.accessToken, {
    remoteJid: `${digits}@s.whatsapp.net`,
    messageId: args.targetMessageId,
    fromMe: false,
    emoji: args.emoji,
  });
  return { messageId: res.messageId };
}

/** The customer's number for an inbound message id (Evolution key id). */
export type MessageRecipientLookup = (messageId: string) => Promise<string | null>;

async function recipientOfInbound(messageId: string): Promise<string | null> {
  const { supabaseAdmin } = await import('@/lib/flows/admin-client');
  const { data } = await supabaseAdmin()
    .from('messages')
    .select('conversation:conversations(contact:contacts(phone))')
    .eq('message_id', messageId)
    .eq('sender_type', 'customer')
    .limit(1)
    .maybeSingle();
  const phone = (data as { conversation?: { contact?: { phone?: string | null } | null } | null } | null)
    ?.conversation?.contact?.phone;
  return phone ?? null;
}

/** How long "digitando…" shows while the AI writes; the reply clears it. */
export const AI_TYPING_MS = 20_000;

/**
 * Meta keys its typing indicator by the inbound message id; Evolution needs
 * the chat, looked up from that message. Marks the message read (as Meta's
 * indicator does) and shows "digitando…". Best-effort: the presence request
 * is held open by Evolution for its delay, so it is not awaited.
 */
export async function evolutionSendTyping(
  args: Base & { messageId: string },
  client: EvolutionClient | null = evolutionClientFromEnv(),
  lookup: MessageRecipientLookup = recipientOfInbound
): Promise<void> {
  const t = target(args.phoneNumberId, client);
  const to = await lookup(args.messageId);
  if (!to) return;
  const digits = to.replace(/\D/g, '');
  await t.client
    .markRead(t.instance, args.accessToken, { remoteJid: `${digits}@s.whatsapp.net`, messageId: args.messageId })
    .catch(() => undefined);
  void t.client
    .sendPresence(t.instance, args.accessToken, { to, presence: 'composing', delayMs: AI_TYPING_MS })
    .catch(() => undefined);
}

/** "digitando…" while a person types in the inbox (no read receipt). */
export async function evolutionSendComposing(
  args: Base & { to: string; delayMs: number },
  client: EvolutionClient | null = evolutionClientFromEnv()
): Promise<void> {
  const t = target(args.phoneNumberId, client);
  void t.client
    .sendPresence(t.instance, args.accessToken, { to: args.to, presence: 'composing', delayMs: args.delayMs })
    .catch(() => undefined);
}

/**
 * Interactive buttons and lists are not reliably delivered to regular
 * WhatsApp accounts, so they go out as a text menu with numbered options.
 */

export async function evolutionSendInteractive(
  args: Base & {
    to: string;
    headerText?: string;
    bodyText: string;
    footerText?: string;
    options: string[];
    contextMessageId?: string;
  },
  client: EvolutionClient | null = evolutionClientFromEnv()
): Promise<EvolutionSendResult> {
  return evolutionSendText(
    {
      phoneNumberId: args.phoneNumberId,
      accessToken: args.accessToken,
      to: args.to,
      text: interactiveAsText(args),
      contextMessageId: args.contextMessageId,
    },
    client
  );
}
