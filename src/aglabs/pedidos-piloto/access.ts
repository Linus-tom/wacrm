import { cache } from 'react';
import { ForbiddenError, getCurrentAccount, UnauthorizedError } from '@/lib/auth/account';
import { hasAccountModule } from '@/aglabs/modules/account-modules';

// Production still has no preview, even for a company with an orders grant.
// With the preview off, don't resolve account context for dashboard loads.
export const getPedidosPilotoAccess = cache(async (): Promise<'allowed' | 'signed-out' | 'unavailable'> => {
  if (process.env.NODE_ENV !== 'development' || process.env.TOMCRM_PEDIDOS_PILOTO !== '1') {
    return 'unavailable';
  }

  try {
    const account = await getCurrentAccount();
    return await hasAccountModule(account, 'orders') ? 'allowed' : 'unavailable';
  } catch (error) {
    if (error instanceof UnauthorizedError) return 'signed-out';
    if (error instanceof ForbiddenError) return 'unavailable';
    throw error;
  }
});
