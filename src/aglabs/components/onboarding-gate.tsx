"use client";

// AG LABS: onboarding entry (#36). Admins of an account that never
// finished it are sent from Início to /bem-vindo, never from other
// screens or direct links, so accounts already in use keep working.
// "Fazer depois" snoozes the redirect in this browser; Início then shows
// a card with what is left. Steps already done elsewhere count: the
// WhatsApp and the AI key are read from their own settings.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { useAssistant, type OnboardingStep } from "@/aglabs/assistant/context";
import { useUiMode } from "@/aglabs/ui-mode";

export const ONBOARDING_PATH = "/bem-vindo";
export const ONBOARDING_STEPS: readonly OnboardingStep[] = ["empresa", "whatsapp", "ia"];
const LATER_EVENT = "aglabs-onboarding-later";
const SETUP_EVENT = "aglabs-setup-changed";

function laterKey(accountId: string) {
  return `aglabs-onboarding-later:${accountId}`;
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(LATER_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(LATER_EVENT, cb);
  };
}

// The gate and Início read the progress at the same time: one request serves both.
let generation = 0;
let shared: { key: string; promise: Promise<Connections> } | null = null;

/** Tells every progress reader to look again (after connecting or saving a key). */
export function refreshSetup() {
  generation++;
  window.dispatchEvent(new Event(SETUP_EVENT));
}

interface Connections {
  whatsapp: boolean;
  ia: boolean;
}

function readConnectionsShared(accountId: string): Promise<Connections> {
  const key = `${accountId}:${generation}`;
  if (shared?.key !== key) {
    const promise = readConnections(accountId);
    shared = { key, promise };
    // a failed read is not kept: the next reader tries again
    promise.catch(() => shared?.promise === promise && (shared = null));
  }
  return shared.promise;
}

async function readConnections(accountId: string): Promise<Connections> {
  const [wa, ai] = await Promise.all([
    createClient().from("whatsapp_config").select("status").eq("account_id", accountId).maybeSingle(),
    fetch("/api/ai/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  return {
    whatsapp: wa.data?.status === "connected",
    ia: Boolean(ai?.configured && ai?.has_key),
  };
}

/**
 * Which onboarding steps are done, from the settings themselves where they
 * live. `enabled` false skips the reads (members, finished onboarding).
 */
export function useSetupProgress(enabled = true) {
  const { accountId } = useAuth();
  const { loaded: profileLoaded, profile } = useAssistant();
  const [connections, setConnections] = useState<{ accountId: string; value: Connections } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    window.addEventListener(SETUP_EVENT, again);
    return () => window.removeEventListener(SETUP_EVENT, again);
  }, []);

  useEffect(() => {
    if (!accountId || !enabled) return;
    let live = true;
    readConnectionsShared(accountId).then(
      (value) => live && setConnections({ accountId, value }),
      (err) => console.error("[aglabs/onboarding] progress failed", err)
    );
    return () => {
      live = false;
    };
  }, [accountId, enabled, tick]);

  const current = connections?.accountId === accountId ? connections.value : null;
  const done: Record<OnboardingStep, boolean> = {
    empresa: profile.onboardingDone.includes("empresa") || profile.businessSummary.trim() !== "",
    whatsapp: current?.whatsapp ?? false,
    ia: current?.ia ?? false,
  };
  const missing = ONBOARDING_STEPS.filter((s) => !done[s]);
  return { loaded: profileLoaded && current !== null, done, missing };
}

/** Whether the onboarding is pending for this admin, and how to snooze it. */
export function useOnboardingStatus() {
  const { accountId, canManageMembers } = useAuth();
  const { loaded: profileLoaded, profile } = useAssistant();
  const open = profileLoaded && canManageMembers && !profile.onboardingCompletedAt;
  const progress = useSetupProgress(open);
  const snoozed = useSyncExternalStore(
    subscribe,
    () => {
      if (!accountId) return false;
      try {
        return localStorage.getItem(laterKey(accountId)) === "1";
      } catch {
        return false;
      }
    },
    () => false
  );
  const pending = open && progress.loaded && progress.missing.length > 0;
  const later = useCallback(() => {
    if (!accountId) return;
    try {
      localStorage.setItem(laterKey(accountId), "1");
    } catch {
      // private browsing: the redirect may come back next time
    }
    window.dispatchEvent(new Event(LATER_EVENT));
  }, [accountId]);
  return { loaded: profileLoaded && (!open || progress.loaded), pending, snoozed, later, progress };
}

export function OnboardingGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { uiMode } = useUiMode();
  const { pending, snoozed } = useOnboardingStatus();

  useEffect(() => {
    if (pending && !snoozed && uiMode === "assistente" && pathname === "/inicio") {
      router.replace(ONBOARDING_PATH);
    }
  }, [pending, snoozed, uiMode, pathname, router]);

  return null;
}
