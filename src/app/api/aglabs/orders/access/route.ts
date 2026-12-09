import { NextResponse } from 'next/server';
import { getOrdersAccess } from '@/aglabs/orders/access';

export const dynamic = 'force-dynamic';

// The dashboard pages are prerendered, so the sidebar asks per session.
// /pedidos and the Tom lookup still enforce access on the server.
export async function GET() {
  let enabled = false;
  try {
    enabled = (await getOrdersAccess()).status === 'allowed';
  } catch {
    enabled = false;
  }
  return NextResponse.json({ enabled }, { headers: { 'Cache-Control': 'private, no-store' } });
}
