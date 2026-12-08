import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, getCurrentAccount, UnauthorizedError, type AccountContext } from '@/lib/auth/account';
import { hasAccountModule } from '@/aglabs/modules/account-modules';
import { getPedidosPilotoAccess } from './access';

vi.mock('@/lib/auth/account', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/auth/account')>(),
  getCurrentAccount: vi.fn(),
}));
vi.mock('@/aglabs/modules/account-modules', () => ({ hasAccountModule: vi.fn() }));

const account = vi.mocked(getCurrentAccount);
const grant = vi.mocked(hasAccountModule);

beforeEach(() => {
  account.mockReset();
  grant.mockReset();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('TOMCRM_PEDIDOS_PILOTO', '1');
});
afterEach(() => vi.unstubAllEnvs());

describe('Pedidos — acesso à prévia', () => {
  it.each([
    ['NODE_ENV', 'production'],
    ['TOMCRM_PEDIDOS_PILOTO', '0'],
  ])('nega sem consultar sessão quando %s=%s', async (key, value) => {
    vi.stubEnv(key, value);
    expect(await getPedidosPilotoAccess()).toBe('unavailable');
    expect(account).not.toHaveBeenCalled();
    expect(grant).not.toHaveBeenCalled();
  });

  it('identifica sessão ausente', async () => {
    account.mockRejectedValue(new UnauthorizedError());
    expect(await getPedidosPilotoAccess()).toBe('signed-out');
    expect(grant).not.toHaveBeenCalled();
  });

  it('não libera um usuário sem vínculo de empresa', async () => {
    account.mockRejectedValue(new ForbiddenError());
    expect(await getPedidosPilotoAccess()).toBe('unavailable');
    expect(grant).not.toHaveBeenCalled();
  });

  it.each([[true, 'allowed'], [false, 'unavailable']] as const)(
    'usa a concessão persistente da sessão quando o resultado é %s', async (enabled, expected) => {
      const ctx = { accountId: 'company-test', role: 'agent' } as AccountContext;
      account.mockResolvedValue(ctx);
      grant.mockResolvedValue(enabled);
      expect(await getPedidosPilotoAccess()).toBe(expected);
      expect(grant).toHaveBeenCalledWith(ctx, 'orders');
    },
  );
});
