import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withCompanyName } from './company';

const db = (name: string | null) =>
  ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: name === null ? null : { name } }) }) }) }),
  }) as unknown as SupabaseClient;

describe('withCompanyName', () => {
  it('puts the signup name before the company instructions', async () => {
    expect(await withCompanyName(db('Barbearia Fictícia'), 'a1', 'Atendemos com hora marcada.')).toBe(
      'The business is called "Barbearia Fictícia". Use this name when the customer asks who they are talking to.\nAtendemos com hora marcada.'
    );
  });

  it('works without instructions and keeps the name on one line', async () => {
    expect(await withCompanyName(db('Loja\n`X`'), 'a1', null)).toBe(
      'The business is called "Loja X". Use this name when the customer asks who they are talking to.'
    );
  });

  it('leaves the prompt alone without a name', async () => {
    expect(await withCompanyName(db(null), 'a1', 'P')).toBe('P');
  });
});
