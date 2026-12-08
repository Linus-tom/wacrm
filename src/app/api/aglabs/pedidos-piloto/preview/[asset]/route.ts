import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getPedidosPilotoAccess } from '@/aglabs/pedidos-piloto/access';

export const runtime = 'nodejs';

const cacheHeaders = { 'Cache-Control': 'private, no-store' };

const assets = {
  'index.html': 'text/html; charset=utf-8',
  'pedido.html': 'text/html; charset=utf-8',
  'fixture.js': 'text/javascript; charset=utf-8',
  'panel.js': 'text/javascript; charset=utf-8',
  'panel.css': 'text/css; charset=utf-8',
  'tom-theme.css': 'text/css; charset=utf-8',
  'logo.svg': 'image/svg+xml',
} as const;

export async function GET(_: Request, { params }: { params: Promise<{ asset: string }> }) {
  const access = await getPedidosPilotoAccess();
  if (access !== 'allowed') {
    return new Response(null, { status: access === 'signed-out' ? 401 : 404, headers: cacheHeaders });
  }
  const { asset } = await params;
  if (!Object.hasOwn(assets, asset)) return new Response(null, { status: 404, headers: cacheHeaders });
  const key = asset as keyof typeof assets;
  const path = key === 'logo.svg'
    ? join(process.cwd(), 'public', 'brand', 'tom-crm-sticker.svg')
    : join(process.cwd(), 'src', 'aglabs', 'pedidos-piloto', key);
  return new Response(await readFile(path, 'utf8'), {
    headers: {
      'Content-Type': assets[key],
      ...cacheHeaders,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; form-action 'none'; frame-ancestors 'self'; base-uri 'none'",
    },
  });
}
