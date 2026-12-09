'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';

export function useAgendaAccess() {
  const { accountId, user, accountRole } = useAuth();
  const path = usePathname();
  const key = `${user?.id}/${accountId}/${accountRole}/${path}`;
  const [allowed, setAllowed] = useState('');
  useEffect(() => {
    if (!user?.id || !accountId || !accountRole || accountRole === 'viewer')
      return;
    const abort = new AbortController();
    fetch('/api/aglabs/agenda?access=1', {
      cache: 'no-store',
      signal: abort.signal,
    })
      .then((response) => {
        if (!abort.signal.aborted) setAllowed(response.ok ? key : '');
      })
      .catch(() => {
        if (!abort.signal.aborted) setAllowed('');
      });
    return () => abort.abort();
  }, [accountId, accountRole, key, user?.id]);
  return allowed === key;
}
