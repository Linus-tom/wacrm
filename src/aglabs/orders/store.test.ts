import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { AccountContext } from '@/lib/auth/account';
import { ordersPlacedBetween } from './store';

describe('contagem de pedidos com limite da Data API', () => {
  it('detecta um resultado parcial mesmo quando o servidor devolve só mil linhas', async () => {
    const rows = Array.from({ length: 1000 }, () => ({
      status: 'recebido', fulfillment: null, amount_cents: null, currency: null,
    }));
    const supabase = createClient('http://fixture.invalid', 'fixture-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async () => Response.json(rows, { headers: { 'Content-Range': '0-999/1001' } }) },
    });
    const result = await ordersPlacedBetween({ accountId: 'fixture-company', supabase } as AccountContext,
      '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z');
    expect(result).toMatchObject({ ok: true, more: true });
    if (result.ok) expect(result.rows).toHaveLength(1000);
  });
});
