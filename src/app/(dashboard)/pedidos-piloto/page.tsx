import { notFound, redirect } from 'next/navigation';
import { getPedidosPilotoAccess } from '@/aglabs/pedidos-piloto/access';
import { PEDIDOS_PILOTO_ASSETS } from '@/aglabs/pedidos-piloto/paths';

export const dynamic = 'force-dynamic';

export default async function PedidosPiloto() {
  const access = await getPedidosPilotoAccess();
  if (access === 'signed-out') redirect('/login');
  if (access !== 'allowed') notFound();

  return (
    <iframe
      title="Prévia do módulo Pedidos"
      src={`${PEDIDOS_PILOTO_ASSETS}/index.html`}
      className="h-full min-h-[78vh] w-full border-0"
    />
  );
}
