import { ONBOARDING_PATH } from '@/aglabs/ai/setup-paths';

export type Landing =
  { kind: 'wait' } | { kind: 'render' } | { kind: 'replace'; href: string };

/** Use one landing decision so transient auth/mode/progress states cannot
 * mount an intermediate page or race to redirect to a different route. */
export function resolveLanding({
  session,
  ready,
  assistenteEntry,
  assistenteHomeRedirect,
  entryReady,
  startWizard,
}: {
  session: 'checking' | 'signed-out' | 'signed-in';
  ready: boolean;
  assistenteEntry: boolean;
  assistenteHomeRedirect: string | null;
  entryReady: boolean;
  startWizard: boolean;
}): Landing {
  if (session === 'signed-out') return { kind: 'replace', href: '/login' };
  if (session === 'checking' || !ready) return { kind: 'wait' };
  if (assistenteEntry) {
    if (!entryReady) return { kind: 'wait' };
    if (startWizard) return { kind: 'replace', href: ONBOARDING_PATH };
    if (assistenteHomeRedirect)
      return { kind: 'replace', href: assistenteHomeRedirect };
  }
  return { kind: 'render' };
}
