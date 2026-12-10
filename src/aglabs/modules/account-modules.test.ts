import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountContext } from '@/lib/auth/account';
import { accountModules, canUseModule, grantedModules, hasAccountModule } from './account-modules';

function makeContext(role: AccountContext['role'], data: unknown, error: unknown = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error });
  const eq = vi.fn().mockReturnThis();
  const select = vi.fn(() => ({ eq, abortSignal: vi.fn().mockReturnThis(), maybeSingle }));
  const from = vi.fn(() => ({ select }));
  const ctx = { accountId: 'current-account', role, supabase: { from } } as unknown as AccountContext;
  return { ctx, from, select, eq, maybeSingle };
}

describe('hasAccountModule', () => {
  it.each(['agent', 'admin', 'owner'] as const)('permite %s com a concessão na empresa atual', async (role) => {
    const { ctx, from, select, eq, maybeSingle } = makeContext(role, { module_key: 'orders' });
    expect(await hasAccountModule(ctx, 'orders')).toBe(true);
    expect(from).toHaveBeenCalledWith('aglabs_account_modules');
    expect(select).toHaveBeenCalledWith('module_key');
    expect(eq.mock.calls).toEqual([['account_id', 'current-account'], ['module_key', 'orders']]);
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });

  it('não permite viewer mesmo que haja concessão', async () => {
    const { ctx, from } = makeContext('viewer', { module_key: 'orders' });
    expect(await hasAccountModule(ctx, 'orders')).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it('nega quando não há uma concessão para o módulo', async () => {
    const { ctx } = makeContext('owner', null);
    expect(await hasAccountModule(ctx, 'orders')).toBe(false);
  });

  it('nega quando a consulta falha, sem quebrar a navegação do CRM', async () => {
    const { ctx } = makeContext('owner', null, { code: 'PGRST205' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await hasAccountModule(ctx, 'orders')).toBe(false);
      expect(log).toHaveBeenCalledWith('[account-modules] entitlement lookup failed:', 'PGRST205');
    } finally {
      log.mockRestore();
    }
  });
});

describe('accountModules', () => {
  function db(data: unknown, error: unknown = null) {
    const eq = vi.fn().mockResolvedValue({ data, error });
    const select = vi.fn(() => ({ eq }));
    return { db: { from: vi.fn(() => ({ select })) } as unknown as SupabaseClient, eq };
  }

  afterEach(() => vi.unstubAllEnvs());

  it('lista só módulos conhecidos e ligados no servidor', async () => {
    vi.stubEnv('TOMCRM_AGENDA_ENABLED', '1');
    vi.stubEnv('TOMCRM_ORDERS_ENABLED', '');
    const { db: client, eq } = db([{ module_key: 'orders' }, { module_key: 'agenda' }, { module_key: 'outro' }]);
    expect(await accountModules(client, 'acc')).toEqual(['agenda']);
    expect(eq).toHaveBeenCalledWith('account_id', 'acc');
  });

  it('falha fechado quando a consulta dá erro', async () => {
    vi.stubEnv('TOMCRM_AGENDA_ENABLED', '1');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await accountModules(db(null, { code: 'XX' }).db, 'acc')).toEqual([]);
    } finally {
      log.mockRestore();
    }
  });
});

describe('canUseModule', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('exige o interruptor do servidor além da concessão', async () => {
    const { ctx, from } = makeContext('owner', { module_key: 'agenda' });
    vi.stubEnv('TOMCRM_AGENDA_ENABLED', '');
    expect(await canUseModule(ctx, 'agenda')).toBe(false);
    expect(from).not.toHaveBeenCalled();
    vi.stubEnv('TOMCRM_AGENDA_ENABLED', '1');
    expect(await canUseModule(ctx, 'agenda')).toBe(true);
  });
});

describe('grantedModules', () => {
  afterEach(() => vi.unstubAllEnvs());

  function ctxWith(role: AccountContext['role'], data: unknown, error: unknown = null) {
    const abortSignal = vi.fn().mockResolvedValue({ data, error });
    const eq = vi.fn(() => ({ abortSignal }));
    const from = vi.fn(() => ({ select: () => ({ eq }) }));
    return { ctx: { accountId: 'acc', role, supabase: { from } } as unknown as AccountContext, from, eq };
  }

  it('lê as concessões da empresa da sessão, filtrando pelo interruptor', async () => {
    vi.stubEnv('TOMCRM_AGENDA_ENABLED', '1');
    vi.stubEnv('TOMCRM_ORDERS_ENABLED', '0');
    const { ctx, eq } = ctxWith('agent', [{ module_key: 'orders' }, { module_key: 'agenda' }]);
    expect(await grantedModules(ctx)).toEqual(['agenda']);
    expect(eq).toHaveBeenCalledWith('account_id', 'acc');
  });

  it('não consulta para visualizador', async () => {
    const { ctx, from } = ctxWith('viewer', [{ module_key: 'agenda' }]);
    expect(await grantedModules(ctx)).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });
});
