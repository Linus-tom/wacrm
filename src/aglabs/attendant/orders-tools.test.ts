import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { customerOrders, registerOrder } from './orders-tools';
import { ToolError } from './agenda-tools';
import { contactRef } from './ref';
import type { Attendant } from './config';

const account = '11111111-1111-4111-8111-111111111111';
const contact = '22222222-2222-4222-8222-222222222222';

function fixture(opts: { orders?: unknown[]; noticeFails?: boolean } = {}) {
  const calls: { path: string; body: unknown }[] = [];
  const db = createClient('http://fixture.invalid', 'fixture-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ path: url.pathname + url.search, body });
        let data: unknown = [];
        let status = 200;
        if (url.pathname.endsWith('/contacts')) data = [{ name: 'Aline Fictícia', phone: null }];
        if (url.pathname.endsWith('/rpc/aglabs_order_create'))
          data = [{ id: '44444444-4444-4444-8444-444444444444', reference: 'P-0007' }];
        if (url.pathname.endsWith('/profiles')) data = [{ user_id: '55555555-5555-4555-8555-555555555555' }];
        if (url.pathname.endsWith('/notifications') && opts.noticeFails) status = 500;
        if (url.pathname.endsWith('/conversations')) data = [{ id: '66666666-6666-4666-8666-666666666666' }];
        if (url.pathname.endsWith('/aglabs_order_snapshots')) data = opts.orders ?? [];
        return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
      },
    },
  });
  const attendant = {
    accountId: account, name: 'Atendente fictícia', modules: ['orders'],
  } as unknown as Attendant;
  return { calls, ctx: { db, attendant, now: Date.now() } };
}

describe('pedidos_registrar', () => {
  it('registra como Novo, marcado como do atendente, e avisa a equipe', async () => {
    const { calls, ctx } = fixture();
    const text = await registerOrder(ctx, {
      conversa: contactRef(account, contact), itens: '2 buquês', entrega_ou_retirada: 'entrega', valor: 45.9,
    });
    expect(text).toContain('P-0007');
    const rpc = calls.find((c) => c.path.includes('aglabs_order_create'))!.body as Record<string, unknown>;
    expect(rpc).toMatchObject({
      p_account_id: account, p_contact_id: contact, p_conversation_id: null, p_status: 'recebido', p_agent_closed: true, p_fulfillment: 'delivery',
      p_amount_cents: 4590, p_customer_name: 'Aline Fictícia', p_summary: '2 buquês',
    });
    const notice = calls.find((c) => c.path.startsWith('/rest/v1/notifications'))!.body as Record<string, unknown>[];
    expect(notice[0]).toMatchObject({ type: 'order_created', title: 'Novo pedido' });
    expect(String(notice[0].body)).toContain('Atendente fictícia registrou o pedido P-0007 de Aline Fictícia');
  });

  it('um aviso que falha não faz o agente registrar de novo', async () => {
    const { ctx } = fixture({ noticeFails: true });
    await expect(registerOrder(ctx, { conversa: contactRef(account, contact), itens: '1 vaso' })).resolves.toContain('P-0007');
  });

  it('recusa referência de outra empresa e pedido vazio', async () => {
    const { ctx } = fixture();
    await expect(registerOrder(ctx, { conversa: contactRef('99999999-9999-4999-8999-999999999999', contact), itens: 'x' }))
      .rejects.toBeInstanceOf(ToolError);
    await expect(registerOrder(ctx, { conversa: contactRef(account, contact), itens: '  ' }))
      .rejects.toThrow('Descreva o pedido.');
  });
});

describe('pedidos_do_cliente', () => {
  it('lista etapa, entrega e valor dos pedidos do cliente', async () => {
    const { ctx } = fixture({
      orders: [{ reference: 'P-0007', status: 'em_producao', summary: '2 buquês', fulfillment: 'delivery',
        amount_cents: 4590, currency: 'BRL', placed_at: '2026-12-11T15:00:00Z' }],
    });
    const text = await customerOrders(ctx, { conversa: contactRef(account, contact) });
    expect(text).toContain('P-0007');
    expect(text).toContain('Em produção');
    expect(text).toContain('entrega');
    expect(text).toMatch(/R\$\s?45,90/);
  });

  it('diz quando não há pedidos', async () => {
    const { ctx } = fixture();
    expect(await customerOrders(ctx, { conversa: contactRef(account, contact) })).toBe('Este cliente ainda não tem pedidos.');
  });
});
