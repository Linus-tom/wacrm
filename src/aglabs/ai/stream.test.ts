import { describe, expect, it } from 'vitest'
import { partialReply, replyDeltas } from './stream'

describe('partialReply', () => {
  it('is empty before the reply starts', () => {
    expect(partialReply('')).toBe('')
    expect(partialReply('{"rep')).toBe('')
    expect(partialReply('```json\n{"reply": ')).toBe('')
  })

  it('reads the reply written so far, also inside a code fence', () => {
    expect(partialReply('```json\n{"reply": "Olá, tudo')).toBe('Olá, tudo')
    expect(partialReply('{"reply":"Pronto.","actions":[{"kind":"note","text":"x"}]}')).toBe('Pronto.')
  })

  it('ignores a "reply" that is not the first key of the answer', () => {
    expect(partialReply('{"actions":[{"kind":"flow","options":[{"label":"A","reply":"Abrimos')).toBe('')
  })

  it('decodes escapes and waits for one cut in half', () => {
    expect(partialReply('{"reply":"linha 1\\nlinha 2 \\"ok\\"')).toBe('linha 1\nlinha 2 "ok"')
    expect(partialReply('{"reply":"a\\')).toBe('a')
    expect(partialReply('{"reply":"a\\u00e')).toBe('a')
    expect(partialReply('{"reply":"a\\u00e9b')).toBe('aéb')
    expect(partialReply('{"reply":"\\ud83d\\ude00!')).toBe('😀!')
    expect(partialReply('{"reply":"x\\ud83d')).toBe('x')
  })
})

describe('replyDeltas', () => {
  it('sends only the new part of the reply', () => {
    const pieces: string[] = []
    const feed = replyDeltas((p) => pieces.push(p))
    let raw = ''
    for (const chunk of ['{"re', 'ply": "Oi', ', Ana', '.", "actions": [{"kind":"note","text":"nada"}', ']}']) {
      raw += chunk
      feed(raw)
    }
    expect(pieces).toEqual(['Oi', ', Ana', '.'])
  })
})
