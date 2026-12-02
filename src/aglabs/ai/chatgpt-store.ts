// AG LABS: keeps the ChatGPT credential (chatgpt.ts) fresh. Access tokens
// expire and refresh tokens are single-use, so a refresh holds a
// per-account lease (migration 9011) and saves the new credential before
// it is used; a request that finds the lease taken waits for that save.
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError, type ProviderResult } from '@/lib/ai/types'
import type { ProviderArgs } from '@/lib/ai/providers/shared'
import {
  credentialFromTokens,
  generateWithCredential,
  parseCredential,
  refreshTokens,
  serializeCredential,
  type ChatGptCredential,
} from './chatgpt'

/** Refresh this long before the access token expires. */
const MARGIN_MS = 5 * 60_000
const LEASE_SECONDS = 30
const WAIT_MS = 15_000

async function readStored(accountId: string): Promise<ChatGptCredential | null> {
  const { data } = await supabaseAdmin()
    .from('ai_configs')
    .select('provider, api_key')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data || data.provider !== 'chatgpt' || !data.api_key) return null
  try {
    return parseCredential(decrypt(data.api_key))
  } catch {
    return null
  }
}

/** The credential encrypted, as ai_configs.api_key holds it. */
export function sealCredential(credential: ChatGptCredential): string {
  return encrypt(serializeCredential(credential))
}

async function saveCredential(credential: ChatGptCredential): Promise<void> {
  const { error } = await supabaseAdmin()
    .from('ai_configs')
    .update({ api_key: sealCredential(credential) })
    .eq('account_id', credential.accountId)
    .eq('provider', 'chatgpt')
  if (error) throw error
}

async function refreshAndSave(credential: ChatGptCredential): Promise<ChatGptCredential> {
  // Another request may have refreshed it just before.
  const stored = (await readStored(credential.accountId)) ?? credential
  if (stored.expires - Date.now() > MARGIN_MS) return stored
  const next = credentialFromTokens(await refreshTokens(stored.refresh), stored.accountId, stored)
  await saveCredential(next)
  return next
}

/** The credential, refreshed first when it is about to expire. */
export async function freshCredential(credential: ChatGptCredential): Promise<ChatGptCredential> {
  if (credential.expires - Date.now() > MARGIN_MS) return credential
  const db = supabaseAdmin()
  const { data: leased, error } = await db.rpc('aglabs_ai_oauth_lease', {
    p_account_id: credential.accountId,
    p_seconds: LEASE_SECONDS,
  })
  if (error) {
    // Without the lease (migration missing) a refresh still beats failing.
    console.error('[aglabs/chatgpt] lease failed; refreshing without it', error.message)
    return refreshAndSave(credential)
  }
  if (leased === true) {
    try {
      return await refreshAndSave(credential)
    } finally {
      await db.from('aglabs_ai_oauth_leases').delete().eq('account_id', credential.accountId)
    }
  }
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 500))
    const stored = await readStored(credential.accountId)
    if (stored && stored.expires - Date.now() > 60_000) return stored
  }
  if (credential.expires > Date.now()) return credential
  throw new AiError('O ChatGPT demorou para renovar o acesso. Tente de novo.', { code: 'timeout', status: 504 })
}

/** Provider entry for generateReply and the assistant: `apiKey` is the
 *  decrypted credential JSON. */
export async function generateChatGpt(args: ProviderArgs): Promise<ProviderResult> {
  const credential = await freshCredential(parseCredential(args.apiKey))
  return generateWithCredential(credential, args)
}
