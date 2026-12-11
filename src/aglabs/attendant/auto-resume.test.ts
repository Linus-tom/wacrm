import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { autoResumeIfIdle } from './auto-resume';
import { minutesLabel } from './labels';

const NOW = Date.parse('2026-12-10T20:00:00Z');

function fakeDb(conv: object | null, teamRows: object[], updated: object | null = { id: 'c1' }) {
  const updates: unknown[] = [];
  const filters: unknown[][] = [];
  const db = {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      let isUpdate = false;
      chain.select = () => chain;
      chain.update = (v: unknown) => {
        isUpdate = true;
        updates.push(v);
        return chain;
      };
      for (const step of ['eq', 'gte'])
        chain[step] = (...args: unknown[]) => {
          if (isUpdate) filters.push(args);
          return chain;
        };
      chain.limit = async () => ({ data: table === 'messages' ? teamRows : [], error: null });
      chain.maybeSingle = async () => ({ data: isUpdate ? updated : conv, error: null });
      return chain;
    },
  } as unknown as SupabaseClient;
  return { db, updates, filters };
}

const paused = (minutesAgo: number) => ({
  ai_autoreply_disabled: true,
  aglabs_ai_paused_at: new Date(NOW - minutesAgo * 60_000).toISOString(),
});
const args = { accountId: 'a1', conversationId: 'c1', autoResumeMinutes: 60 };

describe('autoResumeIfIdle', () => {
  it('devolve ao agente depois do prazo sem mensagem da equipe', async () => {
    const { db, updates, filters } = fakeDb(paused(61), []);
    expect(await autoResumeIfIdle(db, args, NOW)).toBe(true);
    expect(updates).toEqual([{ ai_autoreply_disabled: false, assigned_agent_id: null, ai_reply_count: 0, ai_handoff_summary: null }]);
    // Só a mesma pausa: um clique em Retomar/Assumir no meio vence.
    expect(filters).toContainEqual(['aglabs_ai_paused_at', paused(61).aglabs_ai_paused_at]);
  });

  it('espera o prazo', async () => {
    const { db, updates } = fakeDb(paused(30), []);
    expect(await autoResumeIfIdle(db, args, NOW)).toBe(false);
    expect(updates).toEqual([]);
  });

  it('não retoma se a equipe escreveu no prazo', async () => {
    const { db, updates } = fakeDb(paused(120), [{ id: 'm1' }]);
    expect(await autoResumeIfIdle(db, args, NOW)).toBe(false);
    expect(updates).toEqual([]);
  });

  it('desligado (0) ou conversa não pausada', async () => {
    expect(await autoResumeIfIdle(fakeDb(paused(500), []).db, { ...args, autoResumeMinutes: 0 }, NOW)).toBe(false);
    expect(await autoResumeIfIdle(fakeDb({ ai_autoreply_disabled: false, aglabs_ai_paused_at: null }, []).db, args, NOW)).toBe(false);
  });
});

describe('minutesLabel', () => {
  it.each([
    [15, '15 min'],
    [60, '1 h'],
    [90, '90 min'],
    [240, '4 h'],
  ])('%i', (m, label) => expect(minutesLabel(m)).toBe(label));
});
