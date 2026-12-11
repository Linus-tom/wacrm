'use client';

// AG LABS: the company's modules for the menu (GET /api/aglabs/modules).
// Kept per user, company and role across navigations so items never blink,
// and refreshed when the tab comes back, so a new grant or a revocation
// shows up without a reload. Only drives navigation.
import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '@/hooks/use-auth';
import type { AccountModule } from './account-modules';

const NONE: AccountModule[] = [];
const known = new Map<string, AccountModule[]>();
const pending = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function refresh(key: string) {
  if (pending.has(key)) return;
  const request = fetch('/api/aglabs/modules', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : { modules: [] }))
    .then((body: { modules?: unknown }) => {
      const next = Array.isArray(body.modules) ? (body.modules as AccountModule[]) : NONE;
      const previous = known.get(key);
      if (!previous || previous.join() !== next.join()) {
        known.set(key, next);
        listeners.forEach((notify) => notify());
      }
    })
    .catch(() => {
      /* offline: keep the last known answer */
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function useAccountModules(): AccountModule[] {
  const { accountId, user, accountRole } = useAuth();
  const eligible = Boolean(user?.id && accountId && accountRole && accountRole !== 'viewer');
  const key = eligible ? `${user?.id}/${accountId}/${accountRole}` : '';
  const modules = useSyncExternalStore(
    subscribe,
    () => (key ? known.get(key) ?? NONE : NONE),
    () => NONE
  );

  useEffect(() => {
    if (!key) return;
    refresh(key);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh(key);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [key]);

  return modules;
}
