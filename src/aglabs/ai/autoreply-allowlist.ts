import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * AG LABS: optional test gate for the AI auto-reply.
 *
 * When `AGLABS_AI_AUTOREPLY_ALLOWLIST` lists phone numbers (comma, semicolon or newline
 * separated, any formatting), the auto-reply only answers contacts whose
 * phone matches one of them. Used while an external agent (e.g. a Hermes
 * profile) is being tested on a number that also receives real traffic.
 * Unset or empty keeps the upstream behaviour: everyone is eligible.
 */
export const AUTOREPLY_ALLOWLIST_ENV = 'AGLABS_AI_AUTOREPLY_ALLOWLIST'

const digits = (value: string) => value.replace(/\D/g, '')

export function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(/[,;\n]+/)
      .map(digits)
      .filter((d) => d.length >= 8),
  )
}

export function phoneAllowed(phone: string | null | undefined, allow: Set<string>): boolean {
  if (allow.size === 0) return true
  const p = digits(phone ?? '')
  return p.length > 0 && allow.has(p)
}

/** True when the contact may receive an AI auto-reply. Fails closed. */
export async function autoReplyAllowed(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  raw: string | undefined = process.env[AUTOREPLY_ALLOWLIST_ENV],
): Promise<boolean> {
  const allow = parseAllowlist(raw)
  if (allow.size === 0) return true
  const { data, error } = await db
    .from('contacts')
    .select('phone')
    .eq('id', contactId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !data) return false
  return phoneAllowed(data.phone as string | null, allow)
}
