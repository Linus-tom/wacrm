import { describe, expect, it, vi } from 'vitest';
import type { AccountContext } from '@/lib/auth/account';
import { hasAccountModule } from './account-modules';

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
