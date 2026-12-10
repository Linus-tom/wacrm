import { describe, expect, it } from 'vitest'
import { autoReplyAllowed, parseAllowlist, phoneAllowed } from './autoreply-allowlist'

function db(phone: string | null, error: unknown = null) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: phone === undefined ? null : { phone }, error }),
  }
  return { from: () => chain } as never
}

describe('auto-reply allowlist', () => {
  it('is open when unset or empty', async () => {
    expect(parseAllowlist(undefined).size).toBe(0)
    expect(phoneAllowed('5511999999999', parseAllowlist(' , '))).toBe(true)
    expect(await autoReplyAllowed(db(null), 'a', 'c', '')).toBe(true)
  })

  it('matches digits regardless of formatting', () => {
    const allow = parseAllowlist('+55 (11) 99999-9999; 5521988887777')
    expect(phoneAllowed('5511999999999', allow)).toBe(true)
    expect(phoneAllowed('+55 21 98888-7777', allow)).toBe(true)
    expect(phoneAllowed('5511000000000', allow)).toBe(false)
    expect(phoneAllowed(null, allow)).toBe(false)
  })

  it('fails closed when the contact cannot be read', async () => {
    expect(await autoReplyAllowed(db('5511999999999'), 'a', 'c', '5511999999999')).toBe(true)
    expect(await autoReplyAllowed(db('5511000000000'), 'a', 'c', '5511999999999')).toBe(false)
    expect(await autoReplyAllowed(db('5511999999999', new Error('x')), 'a', 'c', '5511999999999')).toBe(false)
  })
})
