'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import { useAssistant, type OnboardingStep } from '@/aglabs/assistant/context';
import { getOnboardingStatus } from '@/aglabs/ai/setup-paths';
import {
  isConnected,
  loadAiConfigState,
} from '@/aglabs/agent/ai-config-client';
import { firstMissing } from '@/aglabs/agent/use-agent';

export { ONBOARDING_PATH } from '@/aglabs/ai/setup-paths';

const LATER_EVENT = 'aglabs-onboarding-later';
const SETUP_EVENT = 'aglabs-setup-changed';

function laterKey(accountId: string) {
  return `aglabs-onboarding-later:${accountId}`;
}

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(LATER_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(LATER_EVENT, cb);
  };
}

/** Tells the shared progress reader to look again after a wizard step. */
export function refreshSetup() {
  window.dispatchEvent(new Event(SETUP_EVENT));
}

async function readWhatsApp(accountId: string, signal: AbortSignal) {
  const wa = await createClient()
    .from('whatsapp_config')
    .select('status')
    .eq('account_id', accountId)
    .abortSignal(signal)
    .maybeSingle();
  if (wa.error) throw wa.error;
  return wa.data?.status === 'connected';
}

interface SetupRead {
  key: string;
  revision: number;
  whatsapp: PromiseSettledResult<boolean | null>;
  ai: PromiseSettledResult<Awaited<ReturnType<typeof loadAiConfigState>>>;
}

interface OnboardingStatus {
  loaded: boolean;
  entryReady: boolean;
  pending: boolean;
  snoozed: boolean;
  later: () => void;
  agentNeedsInstructions: boolean;
  progress: ReturnType<typeof getOnboardingStatus> & {
    done: Record<OnboardingStep, boolean>;
  };
}

const OnboardingContext = createContext<OnboardingStatus | null>(null);

/** One reader for the landing decision, Início and the wizard. Its result
 * survives navigation between these screens, but not leaving setup routes or
 * changing account/user. Never start onboarding based on incomplete reads. */
export function OnboardingProvider({
  active,
  home,
  children,
}: {
  active: boolean;
  home: boolean;
  children: ReactNode;
}) {
  const {
    user,
    profile: accountProfile,
    accountId,
    canManageMembers,
    canEditSettings,
    loading,
    profileLoading,
  } = useAuth();
  const { loaded: assistantLoaded, profile, attendant } = useAssistant();
  const [result, setResult] = useState<SetupRead | null>(null);
  const [revision, setRevision] = useState(0);
  const resolved = !loading && (!profileLoading || !!accountProfile);
  const canStart = active && resolved && !!accountId && canManageMembers;
  const inspectWizard =
    canStart && assistantLoaded && profile.onboardingCompletedAt !== 'unknown';
  // Do not fetch config twice for the home shortcuts and the setup card.
  // A home shortcut still works if the assistant profile could not be read.
  const inspectAi =
    inspectWizard ||
    (home && resolved && canEditSettings && (!canStart || assistantLoaded));
  const key =
    user && accountId && inspectAi
      ? JSON.stringify([user.id, accountId, inspectWizard])
      : null;
  if (result && result.key !== key) setResult(null);

  useEffect(() => {
    const again = () => setRevision((n) => n + 1);
    window.addEventListener(SETUP_EVENT, again);
    return () => window.removeEventListener(SETUP_EVENT, again);
  }, []);

  useEffect(() => {
    if (!key || !accountId) return;
    const controller = new AbortController();
    // Skip work for a mount torn down before the effects finish (Strict Mode).
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      const [whatsapp, ai] = await Promise.allSettled([
        inspectWizard ? readWhatsApp(accountId, controller.signal) : null,
        loadAiConfigState(),
      ]);
      if (controller.signal.aborted) return;
      for (const read of [whatsapp, ai]) {
        if (read.status === 'rejected')
          console.error('[aglabs/onboarding] progress failed', read.reason);
      }
      setResult({ key, revision, whatsapp, ai });
    });
    return () => controller.abort();
  }, [key, accountId, inspectWizard, revision]);

  const inMemoryLater = useRef(new Set<string>());
  const snoozed = useSyncExternalStore(
    subscribe,
    () => {
      if (!accountId) return false;
      if (inMemoryLater.current.has(accountId)) return true;
      try {
        return localStorage.getItem(laterKey(accountId)) === '1';
      } catch {
        return false;
      }
    },
    () => false
  );
  const later = useCallback(() => {
    if (!accountId) return;
    try {
      localStorage.setItem(laterKey(accountId), '1');
    } catch {
      // Without writable storage, still snooze for the current app session.
      inMemoryLater.current.add(accountId);
    }
    window.dispatchEvent(new Event(LATER_EVENT));
  }, [accountId]);

  const current = result?.key === key ? result : null;
  const aiConfig = current?.ai.status === 'fulfilled' ? current.ai.value : null;
  const done = {
    empresa:
      profile.onboardingDone.includes('empresa') ||
      profile.businessSummary.trim() !== '',
    whatsapp:
      current?.whatsapp.status === 'fulfilled' &&
      current.whatsapp.value === true,
    ia: isConnected(aiConfig),
  };
  const progress = getOnboardingStatus({
    completed: !!profile.onboardingCompletedAt,
    companyDone: done.empresa,
    whatsappConnected: done.whatsapp,
    aiConnected: done.ia,
  });
  const loaded =
    resolved &&
    (!canStart ||
      (assistantLoaded && (!inspectWizard || current?.revision === revision)));
  const pending =
    loaded &&
    inspectWizard &&
    current?.whatsapp.status === 'fulfilled' &&
    aiConfig !== null &&
    progress.missing.length > 0;

  return (
    <OnboardingContext.Provider
      value={{
        loaded,
        // A snoozed or completed tour cannot auto-start. Let returning users
        // open Início while the non-blocking setup card finishes reading.
        entryReady:
          loaded ||
          snoozed ||
          (assistantLoaded && !!profile.onboardingCompletedAt),
        pending,
        snoozed,
        later,
        // A managed agent (AG LABS) answers instead: nothing to finish.
        agentNeedsInstructions:
          attendant.status === 'none' &&
          aiConfig !== null &&
          firstMissing(aiConfig) === 'comportamento',
        progress: { ...progress, done },
      }}
    >
      {children}
    </OnboardingContext.Provider>
  );
}

export function BootstrapLoading() {
  const t = useTranslations('DashboardShell');
  return (
    <div
      className='bg-background flex h-screen items-center justify-center'
      role='status'
    >
      <div className='flex flex-col items-center gap-3'>
        <div className='border-primary h-8 w-8 animate-spin rounded-full border-2 border-t-transparent' />
        <p className='text-muted-foreground text-sm'>{t('loading')}</p>
      </div>
    </div>
  );
}

export function useOnboardingStatus() {
  const status = useContext(OnboardingContext);
  if (!status)
    throw new Error('useOnboardingStatus requires OnboardingProvider');
  return status;
}
