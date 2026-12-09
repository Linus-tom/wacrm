import type { AccountContext } from '@/lib/auth/account';
import { hasMinRole } from '@/lib/auth/roles';

export type AccountModule = 'orders';

/** Use the caller's client so the same entitlement is enforced by RLS. */
export async function hasAccountModule(
  { accountId, role, supabase }: AccountContext,
  module: AccountModule,
): Promise<boolean> {
  if (!hasMinRole(role, 'agent')) return false;

  const { data, error } = await supabase
    .from('aglabs_account_modules')
    .select('module_key')
    .eq('account_id', accountId)
    .eq('module_key', module)
    .abortSignal(AbortSignal.timeout(4_000))
    .maybeSingle();

  if (error) {
    // A missing or unavailable migration must not grant access or break the rest of the CRM.
    console.error('[account-modules] entitlement lookup failed:', error.code);
    return false;
  }
  return data?.module_key === module;
}
