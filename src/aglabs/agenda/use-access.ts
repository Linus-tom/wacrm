'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';

// Agenda access is per user, company and role, not per page: keep the last
// answer across navigations so the menu item never blinks while switching tabs.
const known = new Map<string, boolean>();
const pending = new Map<string, Promise<boolean>>();

function check(key: string): Promise<boolean> {
  const running = pending.get(key);
  if (running) return running;
  const request = fetch('/api/aglabs/agenda?access=1', { cache: 'no-store' })
    .then((response) => response.ok)
    .catch(() => known.get(key) ?? false)
    .then((allowed) => {
      known.set(key, allowed);
      pending.delete(key);
      return allowed;
    });
  pending.set(key, request);
  return request;
}

export function useAgendaAccess() {
  const { accountId, user, accountRole } = useAuth();
  const eligible = Boolean(user?.id && accountId && accountRole && accountRole !== 'viewer');
  const key = eligible ? `${user?.id}/${accountId}/${accountRole}` : '';
  const [answer, setAnswer] = useState<{ key: string; allowed: boolean } | null>(
    () => (key && known.has(key) ? { key, allowed: known.get(key)! } : null)
  );

  useEffect(() => {
    if (!key) return;
    let active = true;
    check(key).then((allowed) => {
      if (active) setAnswer({ key, allowed });
    });
    return () => {
      active = false;
    };
  }, [key]);

  if (!key) return false;
  if (answer?.key === key) return answer.allowed;
  return known.get(key) ?? false;
}
