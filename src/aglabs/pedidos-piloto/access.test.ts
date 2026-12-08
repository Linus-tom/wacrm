import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, getCurrentAccount, UnauthorizedError, type AccountContext } from '@/lib/auth/account';
import { getPedidosPilotoAccess } from './access';

vi.mock('@/lib/auth/account', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/auth/account')>(),
  getCurrentAccount: vi.fn(),
}));

const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';
const account = vi.mocked(getCurrentAccount);

function signIn(accountId: string, role: AccountContext['role']) {
  account.mockResolvedValue({ accountId, role } as AccountContext);
}

beforeEach(() => {
  account.mockReset();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('TOMCRM_PEDIDOS_PILOTO', '1');
  vi.stubEnv('TOMCRM_PEDIDOS_PILOTO_ACCOUNTS', `invalid, ${COMPANY_A} `);
});
afterEach(() => vi.unstubAllEnvs());

describe('Pedidos — acesso à prévia', () => {
  it.each([
    ['NODE_ENV', 'production'],
    ['TOMCRM_PEDIDOS_PILOTO', '0'],
    ['TOMCRM_PEDIDOS_PILOTO_ACCOUNTS', ''],
    ['TOMCRM_PEDIDOS_PILOTO_ACCOUNTS', '*'],
  ])('nega sem consultar sessão quando %s=%s', async (key, value) => {
    vi.stubEnv(key, value);
    expect(await getPedidosPilotoAccess()).toBe('unavailable');
    expect(account).not.toHaveBeenCalled();
  });

  it('identifica sessão ausente', async () => {
    account.mockRejectedValue(new UnauthorizedError());
    expect(await getPedidosPilotoAccess()).toBe('signed-out');
  });

  it('não libera um usuário sem vínculo de empresa', async () => {
    account.mockRejectedValue(new ForbiddenError());
    expect(await getPedidosPilotoAccess()).toBe('unavailable');
  });

  it.each([
    [COMPANY_A, 'agent', 'allowed'],
    [COMPANY_A, 'admin', 'allowed'],
    [COMPANY_A, 'owner', 'allowed'],
    [COMPANY_A, 'viewer', 'unavailable'],
    [COMPANY_B, 'owner', 'unavailable'],
  ] as const)('aplica acesso à empresa %s e perfil %s', async (accountId, role, expected) => {
    signIn(accountId, role);
    expect(await getPedidosPilotoAccess()).toBe(expected);
  });
});
