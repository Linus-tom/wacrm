import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), granted: vi.fn(), professionals: vi.fn() }));
vi.mock('@/lib/auth/account', () => ({
  requireRole: mocks.requireRole,
  toErrorResponse: (e: { status?: number }) => new Response(null, { status: e.status ?? 500 }),
}));
vi.mock('@/aglabs/modules/account-modules', () => ({ grantedModules: mocks.granted }));
vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => {
    const chain = { select: () => chain, eq: () => chain, limit: mocks.professionals };
    return { from: () => chain };
  },
}));
import { GET } from './route';

describe('GET /api/aglabs/modules', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireRole.mockResolvedValue({ accountId: 'acc', role: 'agent' });
  });

  it('lista os módulos da empresa', async () => {
    mocks.granted.mockResolvedValue(['agenda', 'orders']);
    mocks.professionals.mockResolvedValue({ data: [{ id: 'p' }], error: null });
    const res = await GET();
    expect(await res.json()).toEqual({ modules: ['agenda', 'orders'] });
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('esconde a Agenda sem profissional ativa', async () => {
    mocks.granted.mockResolvedValue(['agenda']);
    mocks.professionals.mockResolvedValue({ data: [], error: null });
    expect(await (await GET()).json()).toEqual({ modules: [] });
  });

  it('exige sessão', async () => {
    mocks.requireRole.mockRejectedValue({ status: 401 });
    expect((await GET()).status).toBe(401);
    expect(mocks.granted).not.toHaveBeenCalled();
  });
});
