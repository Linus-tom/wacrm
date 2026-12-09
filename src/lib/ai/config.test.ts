import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

// decrypt is identity in tests so we don't depend on real ciphertext.
vi.mock('@/lib/whatsapp/encryption', () => ({
  decrypt: (v: string) => `plain:${v}`,
}))

import { isAutoReplyConnectionCurrent, loadAiConfig, loadEmbeddingsKey } from './config'

function dbReturning(row: Record<string, unknown> | null): SupabaseClient {
  const chain = {
    from: () => chain,
    select: () => chain,
    eq: () => chain,
    maybeSingle: () => Promise.resolve({ data: row, error: null }),
  }
  return chain as unknown as SupabaseClient
}

const ROW = {
  id: 'cfg-1',
  provider: 'openai',
  model: 'gpt-x',
  base_url: null,
  api_key: 'enc-key',
  system_prompt: null,
  is_active: false,
  auto_reply_enabled: false,
  auto_reply_max_per_conversation: 3,
  embeddings_api_key: null,
}

describe('loadAiConfig requireActive', () => {
  it('returns null for an inactive config by default', async () => {
    expect(await loadAiConfig(dbReturning(ROW), 'acct')).toBeNull()
  })

  it('returns the config when requireActive is false (Playground path)', async () => {
    const config = await loadAiConfig(dbReturning(ROW), 'acct', {
      requireActive: false,
    })
    expect(config).not.toBeNull()
    expect(config!.provider).toBe('openai')
    expect(config!.baseUrl).toBeNull()
    expect(config!.apiKey).toBe('plain:enc-key')
  })

  it('returns null when there is no row', async () => {
    expect(
      await loadAiConfig(dbReturning(null), 'acct', { requireActive: false }),
    ).toBeNull()
  })
})


describe('native AI disconnection', () => {
  it('leaves no saved key for embeddings ingestion', async () => {
    expect(await loadEmbeddingsKey(dbReturning(null), 'acct')).toEqual({ key: null, corrupt: false })
  })

  it('checks only the original active auto-reply connection, without loading a key', async () => {
    const chain = {
      from: vi.fn(() => chain),
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      neq: vi.fn(() => chain),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: { id: 'cfg-1' }, error: null })
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: null, error: new Error('unavailable') }),
    }
    const db = chain as unknown as SupabaseClient
    expect(await isAutoReplyConnectionCurrent(db, 'acct', 'cfg-1')).toBe(true)
    expect(chain.from).toHaveBeenCalledWith('ai_configs')
    expect(chain.select).toHaveBeenCalledWith('id')
    expect(chain.eq.mock.calls).toEqual([
      ['account_id', 'acct'], ['id', 'cfg-1'], ['is_active', true], ['auto_reply_enabled', true],
    ])
    expect(await isAutoReplyConnectionCurrent(db, 'acct', 'cfg-1')).toBe(false)
    await expect(isAutoReplyConnectionCurrent(db, 'acct', 'cfg-1')).rejects.toThrow('unavailable')
  })
})
