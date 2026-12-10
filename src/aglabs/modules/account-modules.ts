// AG LABS: modules a company has (docs/aglabs/MODULOS.md). One registry for
// every module: the grant lives in aglabs_account_modules (written only by
// AG LABS) and each module also has a server switch, off by default, so a
// module can be taken out of a release without touching grants.
// Server only.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountContext } from '@/lib/auth/account';
import { hasMinRole } from '@/lib/auth/roles';

export const ACCOUNT_MODULES = {
  agenda: { label: 'Agenda', env: 'TOMCRM_AGENDA_ENABLED' },
  orders: { label: 'Pedidos', env: 'TOMCRM_ORDERS_ENABLED' },
} as const;

export type AccountModule = keyof typeof ACCOUNT_MODULES;

export function isAccountModule(value: unknown): value is AccountModule {
  return typeof value === 'string' && Object.hasOwn(ACCOUNT_MODULES, value);
}

/** The module's server switch (read at runtime, never NEXT_PUBLIC_). */
export function moduleSwitchedOn(module: AccountModule): boolean {
  return process.env[ACCOUNT_MODULES[module].env] === '1';
}

/** The caller's grant, read with the caller's client so RLS enforces it too. */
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

/** Every module the caller's company may use (one query, RLS-scoped). */
export async function grantedModules({ accountId, role, supabase }: AccountContext): Promise<AccountModule[]> {
  if (!hasMinRole(role, 'agent')) return [];
  const { data, error } = await supabase
    .from('aglabs_account_modules')
    .select('module_key')
    .eq('account_id', accountId)
    .abortSignal(AbortSignal.timeout(4_000));
  if (error) {
    console.error('[account-modules] entitlement lookup failed:', error.code);
    return [];
  }
  return (data ?? [])
    .map((row) => (row as { module_key: unknown }).module_key)
    .filter(isAccountModule)
    .filter(moduleSwitchedOn)
    .sort();
}

/** Switched on and granted to the caller's company (agent and up). */
export async function canUseModule(account: AccountContext, module: AccountModule): Promise<boolean> {
  return moduleSwitchedOn(module) && (await hasAccountModule(account, module));
}

/**
 * Modules in use by a company, for server paths without a user session (the
 * AG LABS agent's tools, the attendant prompt). `db` is the service client;
 * the caller must already have resolved `accountId` from a trusted source.
 * Fails closed: an error means no modules.
 */
export async function accountModules(db: SupabaseClient, accountId: string): Promise<AccountModule[]> {
  const { data, error } = await db
    .from('aglabs_account_modules')
    .select('module_key')
    .eq('account_id', accountId);
  if (error) {
    console.error('[account-modules] lookup failed:', error.code);
    return [];
  }
  return (data ?? [])
    .map((row) => (row as { module_key: unknown }).module_key)
    .filter(isAccountModule)
    .filter(moduleSwitchedOn)
    .sort();
}
