import { cache } from 'react';
import { ForbiddenError, getCurrentAccount, UnauthorizedError } from '@/lib/auth/account';
import { hasMinRole } from '@/lib/auth/roles';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Preview-only allowlist. Real entitlements must be provisioned per account
// by AG LABS; neither a client request nor a user-editable setting grants access.
// With the feature off we don't resolve account context for every dashboard load.
export const getPedidosPilotoAccess = cache(async (): Promise<'allowed' | 'signed-out' | 'unavailable'> => {
  if (process.env.NODE_ENV !== 'development' || process.env.TOMCRM_PEDIDOS_PILOTO !== '1') {
    return 'unavailable';
  }

  const enabledAccounts = new Set((process.env.TOMCRM_PEDIDOS_PILOTO_ACCOUNTS ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter((id) => UUID.test(id)));
  if (!enabledAccounts.size) return 'unavailable';

  try {
    const { accountId, role } = await getCurrentAccount();
    return enabledAccounts.has(accountId.toLowerCase()) && hasMinRole(role, 'agent')
      ? 'allowed'
      : 'unavailable';
  } catch (error) {
    if (error instanceof UnauthorizedError) return 'signed-out';
    if (error instanceof ForbiddenError) return 'unavailable';
    throw error;
  }
});
