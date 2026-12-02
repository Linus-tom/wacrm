// AG LABS: streamed answers for Tom's chat. The model still answers with
// one JSON object ({"reply": "...", "actions": [...]}); while it writes,
// the part of "reply" already written goes to the browser, so the text
// appears as it is produced. Cards come only with the complete answer,
// after the server checks them, exactly as without streaming.
import { AiError, type ProviderResult } from '@/lib/ai/types'
import { MAX_OUTPUT_TOKENS } from '@/lib/ai/defaults'
import {
  mergeConsecutive,
  normalizeUsage,
  providerHttpError,
  toNetworkError,
  type ProviderArgs,
} from '@/lib/ai/providers/shared'

export type OnDelta = (chunk: string) => void

/**
 * The text of "reply" written so far, from a JSON answer still arriving.
 * Escapes are decoded; one cut in half waits for the next chunk. Empty
 * until the model starts the reply.
 */
export function partialReply(raw: string): string {
  // Only as the first key of the answer: flow options also have a
  // "reply", and an answer written in another order simply isn't
  // streamed (it still arrives whole at the end).
  const start = /^\s*(?:```(?:json)?\s*)?\{\s*"reply"\s*:\s*"/.exec(raw)
  if (!start) return ''
  let out = ''
  let i = start.index + start[0].length
  while (i < raw.length) {
    const c = raw[i]
    if (c === '"') break
    if (c !== '\\') {
      out += c
      i++
      continue
    }
    const next = raw[i + 1]
    if (next === undefined) break
    if (next === 'u') {
      const hex = raw.slice(i + 2, i + 6)
      if (hex.length < 4) break
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        i += 2
        continue
      }
      const code = parseInt(hex, 16)
      // A surrogate pair arrives as two escapes; wait for the second half.
      if (code >= 0xd800 && code <= 0xdbff) {
        const low = /^\\u([0-9a-fA-F]{4})/.exec(raw.slice(i + 6))
        if (!low) {
          if (raw.length - (i + 6) < 6) break
          i += 6
          continue
        }
        out += String.fromCharCode(code, parseInt(low[1], 16))
        i += 12
        continue
      }
      out += String.fromCharCode(code)
      i += 6
      continue
    }
    const simple: Record<string, string> = { n: '\n', t: '\t', r: '', b: '', f: '', '"': '"', '\\': '\\', '/': '/' }
    out += simple[next] ?? next
    i += 2
  }
  return out
}

/**
 * Turns the raw model text into reply deltas: each call with the text so
 * far sends only what is new in "reply".
 */
export function replyDeltas(onDelta: OnDelta): (raw: string) => void {
  let sent = 0
  return (raw) => {
    const reply = partialReply(raw)
    if (reply.length > sent) {
      onDelta(reply.slice(sent))
      sent = reply.length
    }
  }
}

/** Calls `onData` with the data of each server-sent event. */
export async function readSse(
  body: ReadableStream<Uint8Array>,
  onData: (data: string, event: string | null) => void,
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const flush = (frame: string) => {
    let event: string | null = null
    const data: string[] = []
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
    }
    if (data.length) onData(data.join('\n'), event)
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let cut: number
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      flush(buffer.slice(0, cut))
      buffer = buffer.slice(cut + 2)
    }
  }
  if (buffer.trim()) flush(buffer)
}

function signalFor(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  return signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]) : AbortSignal.timeout(timeoutMs)
}

/** OpenAI Chat Completions, streamed. Same request as generateOpenAi. */
export async function streamOpenAi(args: ProviderArgs, onText: (soFar: string) => void, signal?: AbortSignal): Promise<ProviderResult> {
  let res: Response
  try {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${args.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: args.model,
        messages: [{ role: 'system', content: args.systemPrompt }, ...mergeConsecutive(args.messages)],
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: signalFor(args.timeoutMs, signal),
    })
  } catch (err) {
    throw toNetworkError(err)
  }
  if (!res.ok || !res.body) throw await providerHttpError('OpenAI', res)

  let text = ''
  let usage: ProviderResult['usage'] = null
  try {
    await readSse(res.body, (data) => {
      if (data === '[DONE]') return
      let chunk: {
        choices?: { delta?: { content?: string } }[]
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
      }
      try {
        chunk = JSON.parse(data)
      } catch {
        return
      }
      const piece = chunk.choices?.[0]?.delta?.content
      if (typeof piece === 'string' && piece) {
        text += piece
        onText(text)
      }
      if (chunk.usage) {
        usage = normalizeUsage({
          prompt: chunk.usage.prompt_tokens,
          completion: chunk.usage.completion_tokens,
          total: chunk.usage.total_tokens,
        })
      }
    })
  } catch (err) {
    throw toNetworkError(err)
  }
  if (!text.trim()) throw new AiError('OpenAI: resposta vazia.', { code: 'empty_response' })
  return { text, usage }
}

/** Anthropic Messages, streamed. Same request as generateAnthropic. */
export async function streamAnthropic(args: ProviderArgs, onText: (soFar: string) => void, signal?: AbortSignal): Promise<ProviderResult> {
  const messages = mergeConsecutive(args.messages)
  while (messages.length > 0 && messages[0].role === 'assistant') messages.shift()
  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': args.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: args.model,
        system: args.systemPrompt,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: messages.length ? messages : [{ role: 'user', content: '(sem mensagem)' }],
        stream: true,
      }),
      signal: signalFor(args.timeoutMs, signal),
    })
  } catch (err) {
    throw toNetworkError(err)
  }
  if (!res.ok || !res.body) throw await providerHttpError('Anthropic', res)

  let text = ''
  let input: number | undefined
  let output: number | undefined
  try {
    await readSse(res.body, (data) => {
      let event: {
        type?: string
        delta?: { type?: string; text?: string }
        message?: { usage?: { input_tokens?: number; output_tokens?: number } }
        usage?: { output_tokens?: number }
        error?: { message?: string }
      }
      try {
        event = JSON.parse(data)
      } catch {
        return
      }
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta' && event.delta.text) {
        text += event.delta.text
        onText(text)
      } else if (event.type === 'message_start') {
        input = event.message?.usage?.input_tokens
        output = event.message?.usage?.output_tokens
      } else if (event.type === 'message_delta') {
        output = event.usage?.output_tokens ?? output
      } else if (event.type === 'error') {
        throw new AiError(`Anthropic: ${event.error?.message ?? 'erro'}`, { code: 'provider_error', status: 502 })
      }
    })
  } catch (err) {
    if (err instanceof AiError) throw err
    throw toNetworkError(err)
  }
  if (!text.trim()) throw new AiError('Anthropic: resposta vazia.', { code: 'empty_response' })
  return { text, usage: normalizeUsage({ prompt: input, completion: output }) }
}
