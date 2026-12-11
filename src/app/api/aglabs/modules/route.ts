// AG LABS: which modules the signed-in user sees in the menu (MODULOS.md).
// Only drives navigation; every module route checks access again.
import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { grantedModules } from '@/aglabs/modules/account-modules';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const account = await requireRole('viewer');
    let modules = await grantedModules(account);
    if (modules.includes('agenda')) {
      // The Agenda shows once it has someone to book with.
      const { data, error } = await supabaseAdmin()
        .from('aglabs_agenda_professionals')
        .select('id')
        .eq('account_id', account.accountId)
        .eq('active', true)
        .limit(1);
      if (error || !data.length) modules = modules.filter((m) => m !== 'agenda');
    }
    return NextResponse.json({ modules }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
