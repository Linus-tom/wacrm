import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPedidosPilotoAccess } from '@/aglabs/pedidos-piloto/access';
import { PEDIDOS_PILOTO_ASSETS } from '@/aglabs/pedidos-piloto/paths';
import { GET } from './route';

vi.mock('@/aglabs/pedidos-piloto/access', () => ({ getPedidosPilotoAccess: vi.fn() }));
const access = vi.mocked(getPedidosPilotoAccess);

function asset(name: string) {
  return GET(new Request(`https://test.invalid${PEDIDOS_PILOTO_ASSETS}/${name}`), {
    params: Promise.resolve({ asset: name }),
  });
}

beforeEach(() => access.mockResolvedValue('allowed'));

describe('Pedidos — assets privados', () => {
  it.each(['index.html', 'pedido.html', 'fixture.js', 'logo.svg'])('protege o arquivo %s', async (name) => {
    access.mockResolvedValue('signed-out');
    const response = await asset(name);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('');
  });

  it('não serve a prévia a uma empresa não habilitada', async () => {
    access.mockResolvedValue('unavailable');
    const response = await asset('index.html');
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
  });

  it('serve somente os arquivos previstos e mantém o iframe de mesma origem sem chamadas externas', async () => {
    const response = await asset('index.html');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const csp = response.headers.get('content-security-policy');
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("connect-src 'none'");
    expect(await response.text()).toContain('Tom CRM');
    expect((await asset('README.md')).status).toBe(404);
  });
});
